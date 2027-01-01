// The page's list of tasks.
import type { Hono } from "hono";
import type { ListRecentTasksPort } from "../../../../core/task/ports/in/list-recent-tasks.port.ts";
import type { AnnotateTasksPort } from "../../../../core/workflow/ports/in/annotate-tasks.port.ts";
import { AnnotateTasksQuery } from "../../../../core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";
import { ListTasksRequest } from "./list-tasks.request.ts";

export function listTasksRoute(
  app: Hono,
  listRecentTasks: ListRecentTasksPort,
  annotateTasks: AnnotateTasksPort,
): void {
  app.get("/api/tasks", (c) => {
    const query = ListTasksRequest.parse(c.req.query("limit")).toQuery();
    const listed = listRecentTasks.execute(query);
    return c.json(annotateTasks.execute(new AnnotateTasksQuery(listed)));
  });
}
