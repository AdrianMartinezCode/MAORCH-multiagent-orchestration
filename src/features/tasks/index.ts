// Tasks in the feature registry (ADR 0137, 0138): the tools of a turn, the
// tools of outside callers and the `/api/tasks` routes. The code is in the
// core and the adapters (ADR 0206); this entry goes when the registry's static
// list does. It stays first in that list: the order of the tools depends on it.
import { taskRoutes } from "../../adapters/in/http/task/task.routes.ts";
import { TASKS_EXTERNAL } from "../../adapters/in/mcp/task/task.tools.ts";
import { TASK_TOOLS } from "../../core/engine/task-tools/task-tools.ts";
import { defineFeature } from "../adapter-types.ts";

export const tasks = defineFeature({
  id: "tasks",
  tools: TASK_TOOLS,
  external: TASKS_EXTERNAL,
  routes: taskRoutes,
});
