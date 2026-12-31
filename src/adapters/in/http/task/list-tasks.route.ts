// The page's list of tasks.
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { ListRecentTasksPort } from "../../../../core/task/ports/in/list-recent-tasks.port.ts";
import { ListTasksRequest } from "./list-tasks.request.ts";

export function listTasksRoute(
  app: Hono,
  listRecentTasks: ListRecentTasksPort,
  reader: () => RunReader,
): void {
  app.get("/api/tasks", (c) => {
    const query = ListTasksRequest.parse(c.req.query("limit")).toQuery();
    const runs = reader();
    const listed = listRecentTasks.execute(query);
    return c.json(listed.map((t) => runs.annotate(t)));
  });
}
