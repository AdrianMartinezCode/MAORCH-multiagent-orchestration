// What callers read of tasks (ADR 0090): one shape for outside sessions
// (`/mcp/external`) and agents (their `get_task` and `list_tasks` tools).

import type { AgentId } from "../../agent/domain/model/agent-id.ts";
import type { Caller } from "../../shared/caller.ts";
import type { Task } from "../../task/domain/model/task.ts";
import type { TaskState } from "../../task/domain/model/task-state.ts";

/** A task as a caller sees it: no internal thread or reply routing. */
export type TaskResponse = {
  task_id: string;
  agent: AgentId;
  state: TaskState;
  requested_by: Caller;
  team?: string;
  result?: string;
  error?: string;
  cost_usd: number;
  /** Only when the task's creator gave one. */
  requested_budget_usd?: number;
  parent_task_id?: string;
  created_at: string;
  updated_at: string;
};

/** A line of a listing: no result text, which can be long. */
export type TaskLineResponse = {
  task_id: string;
  agent: AgentId;
  state: TaskState;
  requested_by: Caller;
  team?: string;
  parent_task_id?: string;
  cost_usd: number;
  requested_budget_usd?: number;
  updated_at: string;
};

const requestedBudget = (t: Task) =>
  t.requestedBudgetUsd === undefined
    ? {}
    : { requested_budget_usd: t.requestedBudgetUsd };

export const taskResponse = (t: Task): TaskResponse => ({
  task_id: t.id,
  agent: t.agent,
  state: t.state,
  requested_by: t.requestedBy,
  ...(t.team && { team: t.team }),
  ...(t.result !== undefined && { result: t.result }),
  ...(t.error !== undefined && { error: t.error }),
  cost_usd: t.costUsd,
  ...requestedBudget(t),
  ...(t.parentTaskId && { parent_task_id: t.parentTaskId }),
  created_at: t.createdAt,
  updated_at: t.updatedAt,
});

export const taskLineResponse = (t: Task): TaskLineResponse => ({
  task_id: t.id,
  agent: t.agent,
  state: t.state,
  requested_by: t.requestedBy,
  ...(t.team && { team: t.team }),
  ...(t.parentTaskId && { parent_task_id: t.parentTaskId }),
  cost_usd: t.costUsd,
  ...requestedBudget(t),
  updated_at: t.updatedAt,
});
