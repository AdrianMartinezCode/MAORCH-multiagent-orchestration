// Tasks over HTTP (ADR 0070, 0138): the page lists, creates and watches tasks
// as the human.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../features/feature-deps.ts";
import { TASK_POLL_MS } from "../sse.ts";
import { cancelTaskRoute } from "./cancel-task.route.ts";
import { createTaskRoute } from "./create-task.route.ts";
import { getTaskRoute } from "./get-task.route.ts";
import { listTasksRoute } from "./list-tasks.route.ts";
import { replyTaskRoute } from "./reply-task.route.ts";
import { streamTaskRoute } from "./stream-task.route.ts";

export function taskRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "tasks" | "workflowViews" | "pollMs">,
): void {
  const { tasks } = deps;
  // `workflow` and `step` are derived on the way out, never stored (ADR 0115).
  const { annotateTasks } = deps.workflowViews;

  listTasksRoute(app, tasks.listRecentTasks, annotateTasks);
  getTaskRoute(app, tasks.getTaskPage, annotateTasks);
  createTaskRoute(app, tasks.createTask, annotateTasks);
  replyTaskRoute(app, tasks.replyTask, annotateTasks);
  cancelTaskRoute(app, tasks.stopTask, annotateTasks);
  streamTaskRoute(app, tasks.readTaskEvents, deps.pollMs ?? TASK_POLL_MS);
}
