// Tasks over HTTP (ADR 0070, 0138): the page lists, creates and watches tasks
// as the human.
import type { Hono } from "hono";
import { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { FeatureDeps } from "../../../../features/feature-deps.ts";
import { TASK_POLL_MS } from "../sse.ts";
import { cancelTaskRoute } from "./cancel-task.route.ts";
import { createTaskRoute } from "./create-task.route.ts";
import { getTaskRoute } from "./get-task.route.ts";
import { listTasksRoute } from "./list-tasks.route.ts";
import { replyTaskRoute } from "./reply-task.route.ts";
import { streamTaskRoute } from "./stream-task.route.ts";

export function taskRoutes(app: Hono, deps: FeatureDeps): void {
  const { store, tasks, events, cancels } = deps;
  // `workflow` and `step` are derived on the way out, never stored (ADR 0115).
  const reader = () => new RunReader(store, deps.definitions);

  listTasksRoute(app, tasks.listRecentTasks, reader);
  getTaskRoute(app, tasks.getTaskPage, reader);
  createTaskRoute(app, tasks.createTask, reader);
  replyTaskRoute(app, tasks.replyTask, reader);
  cancelTaskRoute(
    app,
    store.tasks,
    {
      store,
      tasks: { cancelThreadTask: tasks.cancelThreadTask },
      ...(events && { events }),
      ...(cancels && { cancels }),
    },
    reader,
  );
  streamTaskRoute(app, tasks.readTaskEvents, deps.pollMs ?? TASK_POLL_MS);
}
