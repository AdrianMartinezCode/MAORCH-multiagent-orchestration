// The human hands an agent a task from the page.
import type { Hono } from "hono";
import type { RunReader } from "../../../../core/app/queries/workflow-runs.ts";
import type { CreateTaskPort } from "../../../../core/task/ports/in/create-task.port.ts";
import { CreateTaskRequest } from "./create-task.request.ts";

export function createTaskRoute(
  app: Hono,
  createTask: CreateTaskPort,
  reader: () => RunReader,
): void {
  app.post("/api/tasks", async (c) => {
    // A body that is no JSON is one of the wrong shape.
    const body: unknown = await c.req.json().catch(() => null);
    const command = CreateTaskRequest.parse(body).toCommand("human");
    const task = await createTask.execute(command);
    return c.json(reader().annotate(task), 201);
  });
}
