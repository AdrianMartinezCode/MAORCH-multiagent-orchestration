import { expect, it } from "vitest";
import { ListWorkflowTasksQuery } from "../../../src/core/task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { ListWorkflowTasksUseCase } from "../../../src/core/task/queries/list-workflow-tasks/list-workflow-tasks.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

const input = "Workflow: dev-change\n\nDo it";

const listed = (tasks: InMemoryTaskRepository) =>
  new ListWorkflowTasksUseCase(tasks).execute(new ListWorkflowTasksQuery());

it("lists the tasks that name a workflow, newest first, and leaves out the others", () => {
  const tasks = new InMemoryTaskRepository();
  const old = tasks.seed(
    aTask({ id: "old", input, createdAt: "2026-01-01T00:00:00.000Z" }),
  );
  tasks.seed(aTask({ id: "plain", input: "do it" }));
  tasks.seed(aTask({ id: "prose", input: "use this Workflow: dev-change" }));
  const now = tasks.seed(
    aTask({ id: "now", input, createdAt: "2026-02-01T00:00:00.000Z" }),
  );
  expect(listed(tasks).map(({ task }) => task)).toStrictEqual([now, old]);
});

it("gives each task the task that created it, whether or not that names a workflow", () => {
  const tasks = new InMemoryTaskRepository();
  const lead = tasks.seed(aTask({ id: "lead", input: "do it" }));
  const child = tasks.seed(aTask({ id: "child", input, parentTaskId: "lead" }));
  expect(listed(tasks)).toStrictEqual([{ task: child, parent: lead }]);
});

it("gives a null parent to a task no task created", () => {
  const tasks = new InMemoryTaskRepository();
  const root = tasks.seed(aTask({ id: "root", input }));
  expect(listed(tasks)).toStrictEqual([{ task: root, parent: null }]);
});

it("gives a null parent when the parent id is unknown", () => {
  const tasks = new InMemoryTaskRepository();
  const orphan = tasks.seed(
    aTask({ id: "orphan", input, parentTaskId: "gone" }),
  );
  expect(listed(tasks)).toStrictEqual([{ task: orphan, parent: null }]);
});
