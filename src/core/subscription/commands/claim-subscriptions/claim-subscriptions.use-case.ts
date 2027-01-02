import type { Clock } from "../../../shared/clock.ts";
import { DomainError } from "../../../shared/domain.error.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import type { GetLatestCursorPort } from "../../../task/ports/in/get-latest-cursor.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { GetLatestCursorQuery } from "../../../task/queries/get-latest-cursor/get-latest-cursor.query.ts";
import {
  type ClaimResult,
  type Subscriber,
  Subscription,
} from "../../domain/model/subscription.ts";
import type { CheckTargetPort } from "../../ports/in/check-target.port.ts";
import type { ClaimSubscriptionsPort } from "../../ports/in/claim-subscriptions.port.ts";
import type { SubscriptionRepository } from "../../ports/out/subscription.repository.ts";
import { CheckTargetQuery } from "../../queries/check-target/check-target.query.ts";
import type { ClaimSubscriptionsCommand } from "./claim-subscriptions.command.ts";

/**
 * The session's Stop hook read the calls from its own transcript. A new
 * subscriber starts where the shared one stands, so events since the call are
 * not lost.
 */
export class ClaimSubscriptionsUseCase implements ClaimSubscriptionsPort {
  constructor(
    private readonly subscriptions: Pick<
      SubscriptionRepository,
      "state" | "list" | "start" | "save" | "unsubscribe"
    >,
    private readonly checkTarget: CheckTargetPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly getLatestCursor: GetLatestCursorPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ who, claim }: ClaimSubscriptionsCommand): ClaimResult {
    const shared: Subscriber = { caller: who.caller, session: "" };
    const out: ClaimResult = { subscribed: [], unsubscribed: [], skipped: [] };
    return this.unitOfWork.run(() => {
      const from =
        this.subscriptions.state(shared)?.taskCursor ??
        this.getLatestCursor.execute(new GetLatestCursorQuery());
      for (const { target: raw, level } of claim.subscribe) {
        const target = this.followable(who, raw);
        if (target === null) {
          out.skipped.push(raw);
          continue;
        }
        // A task that ended was told already, or will be told on the shared subscriber.
        if (this.ended(target)) {
          out.skipped.push(target);
          continue;
        }
        const subscription = Subscription.create({
          target,
          level: level ?? "actionable",
          at: new Date(this.clock.now()).toISOString(),
        });
        const state = this.subscriptions.state(who);
        const followed = this.subscriptions.list(who);
        const start = Subscription.startAt(state, followed, from);
        if (start) {
          this.subscriptions.start(who, start, subscription.createdAt);
        }
        this.subscriptions.save(
          who,
          Subscription.repeated(followed, subscription),
        );
        this.subscriptions.unsubscribe(shared, target);
        out.subscribed.push(target);
      }
      for (const raw of claim.unsubscribe) {
        const target = Subscription.normalizeTarget(raw);
        const own = this.subscriptions.unsubscribe(who, target);
        const common = this.subscriptions.unsubscribe(shared, target);
        if (own || common) out.unsubscribed.push(target);
      }
      return out;
    });
  }

  /** The normalized target, or null when the caller may not follow it. */
  private followable(who: Subscriber, raw: string): string | null {
    try {
      return this.checkTarget.execute(new CheckTargetQuery(who.caller, raw));
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      return null;
    }
  }

  private ended(target: string): boolean {
    const id = Subscription.taskIdOf(target);
    if (id === null) return false;
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(id));
    return task !== undefined && Task.isFinal(task.state);
  }
}
