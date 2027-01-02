// What a thread's list row shows beyond its messages: cost, budget, who is
// working, what waits on the human and whether it failed (ui redesign, step 3).

import type { Task } from "../../../task/domain/model/task.ts";
import { withoutTaskHeader } from "../../../task/domain/model/task-notice.ts";
import {
  runWorkflowName,
  workflowRequest,
} from "../../../task/domain/model/workflow-title.ts";
import type { TurnMetrics } from "../../../turn/domain/model/turn-metrics.ts";
import { CANCELLED } from "./message.ts";

/** A `failed` message of a thread, without its body. */
export type FailedMessage = {
  readonly seq: number;
  readonly to: string;
  readonly lastError: string | null;
  /** For a cancelled message, when it was stopped. */
  readonly updatedAt: string;
};

/** A `done` message of a thread, without its body. */
export type FinishedMessage = {
  readonly seq: number;
  readonly to: string;
  readonly createdAt: string;
};

/**
 * Whether a thread failed: one of its tasks did, or a message is dead (not
 * cancelled) and nothing later to the same agent finished.
 */
export const threadFailed = (
  taskStates: readonly Task["state"][],
  failed: readonly FailedMessage[],
  finished: readonly FinishedMessage[],
): boolean =>
  taskStates.includes("failed") ||
  failed.some(
    (f) =>
      f.lastError !== CANCELLED &&
      !finished.some((d) => d.to === f.to && d.seq > f.seq),
  );

/** Whether the human stopped a thread and no message sent after the stop has finished. */
export const threadStopped = (
  failed: readonly FailedMessage[],
  finished: readonly FinishedMessage[],
): boolean =>
  failed.some(
    (f) =>
      f.lastError === CANCELLED &&
      !finished.some((d) => d.seq > f.seq && d.createdAt > f.updatedAt),
  );

/**
 * A task's thread is titled by what was asked (the task's input), never by its
 * "Task <id> from" header, its Workspace line or an answer sent into it (ADR
 * 0065). Other threads take their first message. A workflow run is titled by its
 * request, not by its `Workflow:` header (every run of a workflow would read
 * alike).
 */
export function threadTitle(
  firstBody: string,
  taskInput: string | null,
): string {
  if (taskInput !== null && runWorkflowName(taskInput) !== undefined) {
    return workflowRequest(taskInput);
  }
  const asked = taskInput ?? withoutTaskHeader(firstBody);
  return asked.trimStart().split("\n", 1)[0] ?? "";
}

/**
 * The thread of a step of a run: its brief reads alike from step to step, so the
 * step and the workflow name it.
 */
export function stepTitle(step: string, workflow: string): string {
  return `${step} · ${workflow}`;
}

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
} & ThreadStats;

/** One committed turn in a thread with its metrics, oldest first (ADR 0057). */
export type ThreadTurnMetrics = {
  agent: string;
  at: string;
  metrics?: TurnMetrics;
};
