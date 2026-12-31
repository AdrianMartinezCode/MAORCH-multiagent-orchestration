// The states of a task and the moves between them (ADR 0064, 0065). `Task`
// (task.ts) asks the questions about them.

/** The A2A task states, listed once; the type follows from the list. */
export const TASK_STATES = [
  "submitted",
  "working",
  "input-required",
  "completed",
  "failed",
  "canceled",
] as const;

export type TaskState = (typeof TASK_STATES)[number];

/** States a task never leaves. */
export const FINAL_STATES: readonly TaskState[] = [
  "completed",
  "failed",
  "canceled",
];

export const MOVES: Record<TaskState, readonly TaskState[]> = {
  submitted: ["working", "failed", "canceled"],
  working: ["input-required", "completed", "failed", "canceled"],
  "input-required": ["working", "failed", "canceled"],
  completed: [],
  failed: [],
  canceled: [],
};
