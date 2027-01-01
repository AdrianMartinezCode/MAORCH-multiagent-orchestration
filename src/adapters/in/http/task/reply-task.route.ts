// The human answers a task's question from the page.
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { ReplyTaskPort } from "../../../../core/task/ports/in/reply-task.port.ts";
import { ReplyTaskRequest } from "./reply-task.request.ts";

export function replyTaskRoute(
  app: Hono,
  replyTask: ReplyTaskPort,
  reader: () => RunReader,
): void {
  app.post("/api/tasks/:id/reply", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const command = ReplyTaskRequest.parse(body).toCommand(
      "human",
      c.req.param("id"),
    );
    const task = await replyTask.execute(command);
    return c.json(reader().annotate(task));
  });
}
