// `GET /api/threads` (ADR 0043).
import type { Hono } from "hono";
import type { ListThreadsPort } from "../../../../core/message/ports/in/list-threads.port.ts";
import type { ListThreadWorkflowsPort } from "../../../../core/workflow/ports/in/list-thread-workflows.port.ts";
import { ListThreadWorkflowsQuery } from "../../../../core/workflow/queries/list-thread-workflows/list-thread-workflows.query.ts";
import { ListThreadsRequest } from "./list-threads.request.ts";

export function listThreadsRoute(
  app: Hono,
  listThreads: ListThreadsPort,
  listThreadWorkflows: ListThreadWorkflowsPort,
): void {
  app.get("/api/threads", (c) => {
    const query = ListThreadsRequest.parse(c.req.query("limit")).toQuery();
    const threads = listThreads.execute(query);
    // Workflow and step come from the tasks of each thread (ADR 0115).
    const fields = listThreadWorkflows.execute(
      new ListThreadWorkflowsQuery(threads.map((t) => t.id)),
    );
    return c.json(
      threads.map((t) => {
        const run = fields.get(t.id);
        return run ? { ...t, ...run } : t;
      }),
    );
  });
}
