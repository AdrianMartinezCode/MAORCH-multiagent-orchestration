// The page of one task: it, its events, its subtasks and its callers' chain.
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { Repositories } from "../../../../ports/store/store.ts";

export function getTaskRoute(
  app: Hono,
  tasks: Pick<Repositories["tasks"], "get" | "events" | "children" | "chain">,
  reader: () => RunReader,
): void {
  app.get("/api/tasks/:id", (c) => {
    const id = c.req.param("id");
    const task = tasks.get(id);
    if (!task) return c.json({ error: `no task ${id}` }, 404);
    const runs = reader();
    return c.json({
      task: runs.annotate(task),
      events: tasks.events(id, 0, 10_000),
      children: tasks.children(id).map((t) => runs.annotate(t)),
      chain: tasks
        .chain(id)
        .slice(1)
        .map((t) => runs.annotate(t)),
    });
  });
}
