// What an agent and its running turns look like from the live events.

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { LiveEvent } from "../../../shared/live-event.ts";
import type { TurnMetrics } from "./turn-metrics.ts";

/** `waiting`: the agent has a pending approval, the architecture's "needs you". */
export type AgentState = "idle" | "thinking" | "waiting" | "error";

/**
 * The state to show: a running turn wins, then a pending approval. Derived,
 * not tracked from events, because the asking turn ends (and goes idle)
 * after its approval_requested event.
 */
export function shownState(state: AgentState, pending: number): AgentState {
  if (state === "thinking") return state;
  return pending > 0 ? "waiting" : state;
}

/** One agent's live state: how its last turn ended, and how many run now. */
export type AgentRun = {
  readonly last: "idle" | "error";
  readonly running: number;
};

/**
 * An agent's run state after an event, from the one before (ADR 0050): a
 * turn start adds one running, a finish removes one and records how it
 * ended. Null if the event does not concern turns.
 */
export function stateAfter(
  e: LiveEvent,
  before: AgentRun = { last: "idle", running: 0 },
): { agent: AgentId; run: AgentRun } | null {
  if (e.type === "turn_started") {
    return { agent: e.agent, run: { ...before, running: before.running + 1 } };
  }
  if (e.type === "turn_finished") {
    return {
      agent: e.agent,
      run: {
        // A cancel is the human's choice, not an error (ADR 0058).
        last:
          e.status === "done" || e.status === "cancelled" ? "idle" : "error",
        running: Math.max(0, before.running - 1),
      },
    };
  }
  return null;
}

/** A running turn as the server sees it from events, with its latest metrics (ADR 0053). */
export type LiveTurn = {
  readonly messageId: string;
  readonly agent: AgentId;
  readonly thread: string;
  readonly metrics?: TurnMetrics;
};

/** Keeps the running turns and their latest metrics; a finished turn is dropped. */
export function trackLiveTurns(
  turns: Map<string, LiveTurn>,
  e: LiveEvent,
): void {
  if (e.type === "turn_started") {
    turns.set(e.message.id, {
      messageId: e.message.id,
      agent: e.agent,
      thread: e.message.thread,
    });
  } else if (e.type === "turn_metrics") {
    const t = turns.get(e.messageId);
    if (t) turns.set(e.messageId, { ...t, metrics: e.metrics });
  } else if (e.type === "turn_finished") {
    turns.delete(e.messageId);
  }
}

/** The state an agent shows from its run: thinking while any turn runs. */
export const runState = (r: AgentRun | undefined): AgentState =>
  !r ? "idle" : r.running > 0 ? "thinking" : r.last;
