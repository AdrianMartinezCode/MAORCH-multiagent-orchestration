// What callers read of tasks (ADR 0090): one shape for outside sessions
// (`/mcp/external`) and agents (their `get_task` and `list_tasks` tools).
import type { Task } from "./task.ts";

/** A task as a caller sees it: no internal thread or reply routing. */
export const shownTask = (t: Task) => ({
  task_id: t.id,
  agent: t.agent,
  state: t.state,
  requested_by: t.requestedBy,
  ...(t.team && { team: t.team }),
  ...(t.result !== undefined && { result: t.result }),
  ...(t.error !== undefined && { error: t.error }),
  cost_usd: t.costUsd,
  ...(t.parentTaskId && { parent_task_id: t.parentTaskId }),
  created_at: t.createdAt,
  updated_at: t.updatedAt,
});

/** A line of a listing: no result text, which can be long. */
export const taskLine = (t: Task) => ({
  task_id: t.id,
  agent: t.agent,
  state: t.state,
  requested_by: t.requestedBy,
  ...(t.team && { team: t.team }),
  ...(t.parentTaskId && { parent_task_id: t.parentTaskId }),
  cost_usd: t.costUsd,
  updated_at: t.updatedAt,
});
