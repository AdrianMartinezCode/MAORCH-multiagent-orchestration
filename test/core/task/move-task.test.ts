import { expect, it } from "vitest";
import { MoveTaskCommand } from "../../../src/core/task/commands/move-task/move-task.command.ts";
import { MoveTaskUseCase } from "../../../src/core/task/commands/move-task/move-task.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

const AT = "2030-01-01T00:00:00.000Z";

function setup() {
  const tasks = new InMemoryTaskRepository();
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  return { tasks, moveTask: new MoveTaskUseCase(tasks, clock) };
}

it("moves the task, saves it and returns it", () => {
  const s = setup();
  const task = s.tasks.seed(aTask({ id: "a" }));
  const moved = s.moveTask.execute(
    new MoveTaskCommand("a", "completed", { result: "done" }),
  );
  expect(moved).toEqual({
    ...task,
    state: "completed",
    result: "done",
    updatedAt: AT,
  });
  expect(s.tasks.get("a")).toEqual(moved);
});

it("appends one task.state event, with only the outcome given", () => {
  const s = setup();
  for (const id of ["a", "b", "c", "d"]) s.tasks.seed(aTask({ id }));
  s.moveTask.execute(new MoveTaskCommand("a", "completed"));
  s.moveTask.execute(new MoveTaskCommand("b", "completed", { result: "done" }));
  s.moveTask.execute(new MoveTaskCommand("c", "failed", { error: "boom" }));
  s.moveTask.execute(
    new MoveTaskCommand("d", "input-required", { question: "which X?" }),
  );
  const events = (id: string) =>
    s.tasks.events(id).map((e) => ({ type: e.type, data: e.data }));
  const moved = (data: Record<string, string>) => [
    { type: "task.state", data: { from: "working", ...data } },
  ];
  expect(events("a")).toEqual(moved({ state: "completed" }));
  expect(events("b")).toEqual(moved({ state: "completed", result: "done" }));
  expect(events("c")).toEqual(moved({ state: "failed", error: "boom" }));
  expect(events("d")).toEqual(
    moved({ state: "input-required", question: "which X?" }),
  );
});

it("returns null for an unknown id, recording no event", () => {
  const s = setup();
  const out = s.moveTask.execute(new MoveTaskCommand("t_missing", "working"));
  expect(out).toBeNull();
  expect(s.tasks.get("t_missing")).toBeNull();
  expect(s.tasks.latestCursor()).toBe(0);
});

it("returns null for a refused move, changing nothing", () => {
  const s = setup();
  const task = s.tasks.seed(aTask({ id: "a", state: "submitted" }));
  const out = s.moveTask.execute(
    new MoveTaskCommand("a", "completed", { result: "no" }),
  );
  expect(out).toBeNull();
  expect(s.tasks.get("a")).toEqual(task);
  expect(s.tasks.latestCursor()).toBe(0);
});
