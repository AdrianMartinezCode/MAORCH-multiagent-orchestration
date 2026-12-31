// The page's list of tasks.
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { Repositories } from "../../../../ports/store/store.ts";

export function listTasksRoute(
  app: Hono,
  tasks: Pick<Repositories["tasks"], "list">,
  reader: () => RunReader,
): void {
  app.get("/api/tasks", (c) => {
    const limit = Number(c.req.query("limit") ?? 100);
    if (!Number.isInteger(limit) || limit <= 0) {
      return c.json({ error: "limit must be a positive integer" }, 400);
    }
    const runs = reader();
    // An unfinished task may wait for the human: it is never cut off.
    const listed = tasks.list({ limit, allUnfinished: true });
    return c.json(listed.map((t) => runs.annotate(t)));
  });
}
