// The human may stop any task: the same as cancelling its thread (ADR 0058).
import type { Hono } from "hono";
import { cancelThread } from "../../../../core/app/cancel.ts";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { Repositories } from "../../../../ports/store/store.ts";

export function cancelTaskRoute(
  app: Hono,
  tasks: Pick<Repositories["tasks"], "get">,
  cancel: Parameters<typeof cancelThread>[0],
  reader: () => RunReader,
): void {
  app.post("/api/tasks/:id/cancel", (c) => {
    const task = tasks.get(c.req.param("id"));
    if (!task) return c.json({ error: "no such task" }, 404);
    cancelThread(cancel, task.thread);
    const after = tasks.get(task.id);
    return c.json(after ? reader().annotate(after) : after);
  });
}
