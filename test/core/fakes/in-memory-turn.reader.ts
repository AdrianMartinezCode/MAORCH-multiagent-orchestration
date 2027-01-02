import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import type {
  Message,
  StoredMessage,
} from "../../../src/core/message/domain/model/message.ts";
import type { AgentActivity } from "../../../src/core/turn/domain/model/agent-activity.ts";
import type { TurnStep } from "../../../src/core/turn/domain/model/turn-step.ts";
import type { TurnReader } from "../../../src/core/turn/ports/out/turn.reader.ts";
import { InMemorySessionRepository } from "./in-memory-session.repository.ts";
import { InMemoryTurnRepository } from "./in-memory-turn.repository.ts";

/**
 * Behaves as the SQLite one: see test/turn-repositories.contract.test.ts.
 * Seed turns through `turns.save` and sessions through `sessions.save`.
 */
export class InMemoryTurnReader implements TurnReader {
  readonly turns = new InMemoryTurnRepository();
  readonly sessions = new InMemorySessionRepository();
  /** In queue order. */
  private readonly messages: StoredMessage[] = [];
  private readonly audits: AuditEntry[] = [];

  enqueue(message: Message): void {
    this.messages.push({
      ...structuredClone(message),
      status: "queued",
      attempts: 0,
    });
  }

  /** Claims the agent's oldest queued message. */
  claim(agent: string): void {
    const next = this.messages.find(
      (m) => m.to === agent && m.status === "queued",
    );
    if (!next) return;
    this.change(next.id, {
      status: "claimed",
      attempts: next.attempts + 1,
    });
  }

  complete(id: string): void {
    this.change(id, { status: "done" });
  }

  fail(id: string, reason: string): void {
    this.change(id, { status: "failed", lastError: reason });
  }

  audit(entry: AuditEntry): void {
    this.audits.push(structuredClone(entry));
  }

  activity(agent: string, turnLimit = 20): AgentActivity {
    const pending = this.messages.filter(
      (m) => m.to === agent && ["queued", "claimed"].includes(m.status),
    );
    const turns = this.turns
      .saved()
      .filter((s) => s.turn.agent === agent)
      .flatMap(({ turn, steps, at }) => {
        const seq = this.messages.findIndex((m) => m.id === turn.messageId);
        const trigger = this.messages[seq];
        if (!trigger) return [];
        const detail = {
          messageId: turn.messageId,
          thread: trigger.thread,
          from: trigger.from,
          trigger: trigger.body,
          output: turn.outputText,
          at,
          stepCount: steps.length,
          audit: this.audits.filter((a) => a.messageId === turn.messageId),
          ...(turn.metrics && { metrics: turn.metrics }),
        };
        return [{ seq, detail }];
      })
      .sort((a, b) => b.detail.at.localeCompare(a.detail.at) || b.seq - a.seq)
      .slice(0, turnLimit)
      .map((t) => t.detail);
    return structuredClone({
      sessions: this.sessions.list(agent),
      pending,
      turns,
    });
  }

  lastAnswer(thread: string, agent: string): string | undefined {
    const mine = this.activity(agent, Number.MAX_SAFE_INTEGER).turns;
    return mine.find((t) => t.thread === thread)?.output;
  }

  turnSteps(agent: string, messageId: string): TurnStep[] | undefined {
    const mine = this.turns
      .saved()
      .some((s) => s.turn.agent === agent && s.turn.messageId === messageId);
    return mine ? this.turns.steps(messageId) : undefined;
  }

  private change(id: string, fields: Partial<StoredMessage>): void {
    const at = this.messages.findIndex((m) => m.id === id);
    const found = this.messages[at];
    if (!found) throw new Error(`No message ${id}`);
    this.messages[at] = { ...found, ...fields };
  }
}
