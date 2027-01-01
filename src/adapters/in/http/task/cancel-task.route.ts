// The human may stop any task: the same as cancelling its thread (ADR 0058).
import type { Hono } from "hono";
import { StopTaskCommand } from "../../../../core/engine/stop-task/stop-task.command.ts";
import type { StopTaskPort } from "../../../../core/engine/stop-task/stop-task.port.ts";
import type { AnnotateTasksPort } from "../../../../core/workflow/ports/in/annotate-tasks.port.ts";
import { AnnotateTasksQuery } from "../../../../core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";

export function cancelTaskRoute(
  app: Hono,
  stopTask: StopTaskPort,
  annotateTasks: AnnotateTasksPort,
): void {
  app.post("/api/tasks/:id/cancel", (c) => {
    const task = stopTask.execute(new StopTaskCommand(c.req.param("id")));
    const [annotated] = annotateTasks.execute(new AnnotateTasksQuery([task]));
    return c.json(annotated);
  });
}
