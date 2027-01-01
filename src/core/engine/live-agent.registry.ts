import type { AgentId } from "../agent/domain/model/agent-id.ts";
import type { EventSubscriber } from "../shared/event.subscriber.ts";
import type { LiveEvent } from "../shared/live-event.ts";
import {
  type AgentRun,
  type LiveTurn,
  liveTurnAfter,
  stateAfter,
} from "../turn/domain/model/live-turn.ts";

/** The server's view of each agent, kept current from live events. */
export class LiveAgentRegistry {
  private readonly runs = new Map<AgentId, AgentRun>();
  private readonly turns = new Map<string, LiveTurn>();

  /** Keeps both views from `events` on; returns the unsubscribe function. */
  follow(events: EventSubscriber): () => void {
    return events.subscribe((e) => {
      this.keepTurn(e);
      const agent = "agent" in e ? e.agent : undefined;
      const change = stateAfter(e, agent ? this.runs.get(agent) : undefined);
      if (change) this.runs.set(change.agent, change.run);
    });
  }

  /** The agent's runs; undefined before its first turn. */
  run(agent: AgentId): AgentRun | undefined {
    return this.runs.get(agent);
  }

  /** The agent's running turns, with their latest metrics (ADR 0053). */
  live(agent: AgentId): LiveTurn[] {
    return [...this.turns.values()].filter((t) => t.agent === agent);
  }

  private keepTurn(e: LiveEvent): void {
    const id = "messageId" in e ? e.messageId : undefined;
    const change = liveTurnAfter(e, id ? this.turns.get(id) : undefined);
    if (!change) return;
    if (change.turn) this.turns.set(change.messageId, change.turn);
    else this.turns.delete(change.messageId);
  }
}
