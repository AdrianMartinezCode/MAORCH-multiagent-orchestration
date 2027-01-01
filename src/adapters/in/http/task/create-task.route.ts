// The human hands an agent a task from the page.
import type { Hono } from "hono";
import type { CreateTaskPort } from "../../../../core/task/ports/in/create-task.port.ts";
import type { AnnotateTasksPort } from "../../../../core/workflow/ports/in/annotate-tasks.port.ts";
import { AnnotateTasksQuery } from "../../../../core/workflow/queries/annotate-tasks/annotate-tasks.query.ts";
import { CreateTaskRequest } from "./create-task.request.ts";
import { taskResponse } from "./task.response.ts";

export function createTaskRoute(
  app: Hono,
  createTask: CreateTaskPort,
  annotateTasks: AnnotateTasksPort,
): void {
  app.post("/api/tasks", async (c) => {
    // A body that is no JSON is one of the wrong shape.
    const body: unknown = await c.req.json().catch(() => null);
    const command = CreateTaskRequest.parse(body).toCommand("human");
    const task = await createTask.execute(command);
    const labels = annotateTasks.execute(new AnnotateTasksQuery([task]));
    return c.json(taskResponse(task, labels), 201);
  });
}
