// The agent task tools (ADR 0065, 0090) as a feature module (ADR 0137):
// create_task, update_task, reply_task, cancel_task, get_task and list_tasks,
// plugged into the registry. Their parsing, gate term, guards and effect are in
// core/engine/task-tools, and the task's rules in core/task. The rest of tasks
// stays in core because core reads it: the task `Action` variants (address
// builds them), the watchdog and timeouts, and the frontmatter keys
// `accepts_tasks_from`, `max_budget_usd` and `max_concurrent_tasks` with the
// `accepts_tasks_from/2` fact. Outside callers' task actions take the tools'
// gate term too.
// Outside callers' seven task tools on `/mcp/external` and the `/api/tasks`
// routes are here too (ADR 0138); the notice tools, the `/external/*` routes,
// `handleExternal` and auth stay core.
import { taskRoutes } from "../../adapters/in/http/task/task.routes.ts";

import { TASK_TOOLS } from "../../core/engine/task-tools/task-tools.ts";
import { defineFeature } from "../adapter-types.ts";
import { TASKS_EXTERNAL } from "./app/external.ts";

export const tasks = defineFeature({
  id: "tasks",
  tools: TASK_TOOLS,
  external: TASKS_EXTERNAL,
  routes: taskRoutes,
});
