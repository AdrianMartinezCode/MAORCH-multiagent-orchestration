// The human answers a task's question from the page.
import type { Hono } from "hono";
import type { ReplyTaskPort } from "../../../../core/task/ports/in/reply-task.port.ts";
import type { AnnotateTasksPort } from "../../../../core/workflow/ports/in/annotate-tasks.port.ts";
import { AnnotateTasksQuery } from "../../../../core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";
import { ReplyTaskRequest } from "./reply-task.request.ts";
import { taskResponse } from "./task.response.ts";

export function replyTaskRoute(
  app: Hono,
  replyTask: ReplyTaskPort,
  annotateTasks: AnnotateTasksPort,
): void {
  app.post("/api/tasks/:id/reply", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const command = ReplyTaskRequest.parse(body).toCommand(
      "human",
      c.req.param("id"),
    );
    const task = await replyTask.execute(command);
    const labels = annotateTasks.execute(new AnnotateTasksQuery([task]));
    return c.json(taskResponse(task, labels));
  });
}
