// A task (ADR 0064).
import type { Caller } from "../../../domain/caller.ts";
import type { AgentId, TeamId } from "../../../domain/types.ts";
import type { TaskState } from "./task-state.ts";

export type Task = {
  /** `t_` + 8 hex. */
  id: string;
  /** The agent that does the work. */
  agent: AgentId;
  requestedBy: Caller;
  /** The task whose run created this one. */
  parentTaskId?: string;
  /** `task:<id>`: the thread the task's messages run in. */
  thread: string;
  /** The caller's thread, where an agent caller hears back (ADR 0065). */
  replyThread?: string;
  /** The message whose turn created the task. */
  cause?: string;
  input: string;
  state: TaskState;
  result?: string;
  error?: string;
  budgetUsd?: number;
  /** The repo the task's agent works in, when the caller named one (ADR 0073). */
  workspace?: string;
  /** The `team:<id>` it was addressed to; `agent` is that team's lead (ADR 0096). */
  team?: TeamId;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
  /**
   * Set only when the page's routes serialize the task: the workflow named by
   * an input starting `Workflow: <name>`, and its current step (ADR 0115).
   * Never stored.
   */
  workflow?: string;
  step?: string;
};

export type NewTask = Pick<Task, "agent" | "requestedBy" | "input"> &
  Partial<
    Pick<
      Task,
      | "id"
      | "parentTaskId"
      | "replyThread"
      | "cause"
      | "budgetUsd"
      | "workspace"
      | "team"
    >
  >;
