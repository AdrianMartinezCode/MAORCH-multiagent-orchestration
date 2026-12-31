// A task's stored event log (ADR 0064).
export type TaskEventType =
  | "task.state"
  | "run.started"
  | "tool.called"
  | "subagent.started"
  | "subagent.done"
  | "run.done"
  | "run.timeout"
  | "run.stalled"
  | "message"
  /** A run's plan was set, revised, approved or a step marked (ADR 0120). */
  | "plan.updated"
  /** Someone rated the task's result, or its feedback was resolved (ADR 0126). */
  | "feedback.given"
  | "feedback.resolved"
  /** An approved `land_plugin` landed this checkout; `register_plugin` may follow without an ask (ADR 0161). */
  | "plugin.landed"
  /** `register_plugin` added this task's workspace as a plugin (ADR 0161). */
  | "plugin.registered";

export type TaskEvent = {
  taskId: string;
  /** From 1, per task. */
  seq: number;
  type: TaskEventType;
  data: Record<string, unknown>;
  at: string;
};
