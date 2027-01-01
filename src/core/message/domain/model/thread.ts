// What a thread's list row shows beyond its messages: cost, budget, who is
// working, what waits on the human and whether it failed (ui redesign, step 3).

import type { TurnMetrics } from "../../../turn/domain/model/turn-metrics.ts";

export const Thread = {
  /** The id of a new thread, from a fresh short id. */
  idFrom: (shortId: string) => `t-${shortId}`,
};

export type ThreadStats = {
  /** Turn costs, or the thread's task cost when that is larger; omitted at 0. */
  costUsd?: number;
  /** Sum of the budgets of the thread's tasks; omitted when none has one. */
  budgetUsd?: number;
  /** Agents with a queued or running message, in message order. */
  activeAgents: string[];
  /** The agent of the newest committed turn. */
  lastAgent?: string;
  /** Pending questions and approvals. */
  needsYou: number;
  /** A message is dead and nothing later to that agent finished, or the task failed. */
  failed: boolean;
  /** The human stopped it and nothing sent since has finished; omitted otherwise. */
  cancelled?: boolean;
};

/**
 * What a thread cost: its turns' sum or its tasks' sum, whichever is larger,
 * never both (ADR 0115). Metrics uses it too, so the two screens agree.
 */
export const combinedCost = (turnCost: number, taskCost: number): number =>
  Math.max(turnCost, taskCost);

/** One thread in `GET /api/threads`. */
export type ThreadSummary = {
  id: string;
  /** Sender of the first message: `human`, `source:<name>` or `schedule:<name>`. */
  root: string;
  /** First line of the first message. */
  title: string;
  messages: number;
  lastAt: string;
  /** Messages still queued or running: what Stop would cancel (ADR 0058). */
  active: number;
  /** The workflow of the thread's newest workflow task, and its step; added by the route (ADR 0115). */
  workflow?: string;
  step?: string;
} & ThreadStats;

/** One committed turn in a thread with its metrics, oldest first (ADR 0057). */
export type ThreadTurnMetrics = {
  agent: string;
  at: string;
  metrics?: TurnMetrics;
};
