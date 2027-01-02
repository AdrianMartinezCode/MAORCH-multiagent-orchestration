// The page of one task: it, its events, its subtasks and its callers' chain.
import type { Hono } from "hono";
import type { GetTaskPagePort } from "../../../../core/task/ports/in/get-task-page.port.ts";
import { GetTaskPageQuery } from "../../../../core/task/queries/get-task-page/get-task-page.query.ts";
import type { AnnotateTasksPort } from "../../../../core/workflow/ports/in/annotate-tasks.port.ts";
import { AnnotateTasksQuery } from "../../../../core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";
import { taskResponse } from "./task.response.ts";

export function getTaskRoute(
  app: Hono,
  getTaskPage: GetTaskPagePort,
  annotateTasks: AnnotateTasksPort,
): void {
  app.get("/api/tasks/:id", (c) => {
    const { task, events, subtasks, above } = getTaskPage.execute(
      new GetTaskPageQuery(c.req.param("id")),
    );
    const labels = annotateTasks.execute(
      new AnnotateTasksQuery([task, ...subtasks, ...above]),
    );
    return c.json({
      task: taskResponse(task, labels),
      events,
      children: subtasks.map((t) => taskResponse(t, labels)),
      chain: above.map((t) => taskResponse(t, labels)),
    });
  });
}
