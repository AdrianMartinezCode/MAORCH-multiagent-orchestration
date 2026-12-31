import { ChainError } from "../../../core/model/domain/errors/chain.error.ts";
import type {
  Attempt,
  ModelEvent,
  ModelRequest,
} from "../../../core/model/domain/model/model-call.ts";
import {
  type ChainMember,
  chainOrder,
  chainQueue,
  estimateTokens,
  type SkipReason,
  skipReason,
} from "../../../core/model/domain/model/model-chain.ts";
import { classify } from "../../../core/model/domain/model/model-error.ts";
import type { Health } from "../../../core/model/domain/model/model-health.ts";
import type { Strategy } from "../../../core/model/domain/model/models-config.ts";
import type { ModelGateway } from "../../../core/model/ports/out/model.gateway.ts";
import type { Clock } from "../../../core/shared/clock.ts";

// A fallback chain (ADR 0062): walk the candidates in order, skip the ones that
// cannot take the call, classify each failure, record every attempt.

/** A chain member and what the chain knows about it. */
export type Member = ChainMember & { adapter: ModelGateway };

type Done = Extract<ModelEvent, { type: "done" }>;

export class ChainModelGateway implements ModelGateway {
  private calls = 0;

  constructor(
    readonly id: string,
    private readonly members: Member[],
    private readonly health: Health,
    private readonly clock: Clock,
    private readonly strategy: Strategy = "priority",
  ) {}

  /** Why a member is skipped for this request, if it is. */
  private skip(
    m: Member,
    req: ModelRequest,
    tokens: number,
  ): SkipReason | undefined {
    return skipReason(m, req, tokens, this.health.unavailable(m.adapter.id));
  }

  async *complete(req: ModelRequest): AsyncIterable<ModelEvent> {
    const tokens = estimateTokens(req);
    const attempts: Attempt[] = [];
    const ordered = chainOrder(this.members, this.strategy, this.calls++);
    const verdicts = ordered.map((member) => ({
      member,
      skip: this.skip(member, req, tokens),
    }));
    for (const { member, skip } of verdicts) {
      if (!skip) continue;
      attempts.push({
        model: member.adapter.id,
        outcome: "skipped",
        reason: skip.reason,
      });
    }

    for (const m of chainQueue(verdicts)) {
      const id = m.adapter.id;
      const started = this.clock.now();
      this.health.started(id);
      try {
        const events = await collectAll(m.adapter.complete(req));
        this.health.succeeded(id);
        attempts.push({
          model: id,
          outcome: "ok",
          ms: this.clock.now() - started,
        });
        const done =
          events.at(-1)?.type === "done" ? (events.pop() as Done) : undefined;
        yield* events;
        yield { ...done, type: "done", attempts };
        return;
      } catch (err) {
        const c = classify(err, this.clock.now());
        if (c.cls !== "aborted") this.health.failed(id, c);
        attempts.push({
          model: id,
          outcome: "failed",
          reason: c.cls,
          ms: this.clock.now() - started,
          ...(c.status && { status: c.status }),
          error: c.message,
        });
        if (c.action === "stop") {
          if (c.cls === "aborted") throw err;
          throw new ChainError(this.id, attempts, err);
        }
      }
    }
    throw new ChainError(this.id, attempts);
  }

  cost(): number {
    return 0; // each member reports its own cost in `done`
  }
}

/** Buffers a call: a candidate that fails halfway must not have yielded anything. */
async function collectAll(
  events: AsyncIterable<ModelEvent>,
): Promise<ModelEvent[]> {
  const out: ModelEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}
