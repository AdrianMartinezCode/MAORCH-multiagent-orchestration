// The page of one task: it, its events, its subtasks and its callers' chain.
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { GetTaskPagePort } from "../../../../core/task/ports/in/get-task-page.port.ts";
import { GetTaskPageQuery } from "../../../../core/task/queries/get-task-page/get-task-page.query.ts";

export function getTaskRoute(
  app: Hono,
  getTaskPage: GetTaskPagePort,
  reader: () => RunReader,
): void {
  app.get("/api/tasks/:id", (c) => {
    const { task, events, subtasks, above } = getTaskPage.execute(
      new GetTaskPageQuery(c.req.param("id")),
    );
    const runs = reader();
    return c.json({
      task: runs.annotate(task),
      events,
      children: subtasks.map((t) => runs.annotate(t)),
      chain: above.map((t) => runs.annotate(t)),
    });
  });
}
