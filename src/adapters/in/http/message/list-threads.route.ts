// `GET /api/threads` (ADR 0043).
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { ListThreadsPort } from "../../../../core/message/ports/in/list-threads.port.ts";
import { ListThreadsQuery } from "../../../../core/message/queries/list-threads/list-threads.query.ts";

export function listThreadsRoute(
  app: Hono,
  listThreads: ListThreadsPort,
  reader: () => RunReader,
): void {
  app.get("/api/threads", (c) => {
    const raw = c.req.query("limit");
    const limit = raw === undefined ? 100 : Number(raw);
    if (!Number.isInteger(limit) || limit <= 0 || limit > 1000) {
      return c.json({ error: "limit must be an integer from 1 to 1000" }, 400);
    }
    const threads = listThreads.execute(new ListThreadsQuery(limit));
    // Workflow and step come from the tasks of each thread (ADR 0115).
    const fields = reader().threadFields(threads.map((t) => t.id));
    return c.json(
      threads.map((t) => {
        const run = fields.get(t.id);
        return run ? { ...t, ...run } : t;
      }),
    );
  });
}
