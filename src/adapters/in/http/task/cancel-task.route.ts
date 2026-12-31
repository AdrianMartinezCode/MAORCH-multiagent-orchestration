// The human may stop any task: the same as cancelling its thread (ADR 0058).
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import { StopTaskCommand } from "../../../../core/engine/stop-task/stop-task.command.ts";
import type { StopTaskPort } from "../../../../core/engine/stop-task/stop-task.port.ts";

export function cancelTaskRoute(
  app: Hono,
  stopTask: StopTaskPort,
  reader: () => RunReader,
): void {
  app.post("/api/tasks/:id/cancel", (c) => {
    const task = stopTask.execute(new StopTaskCommand(c.req.param("id")));
    return c.json(reader().annotate(task));
  });
}
