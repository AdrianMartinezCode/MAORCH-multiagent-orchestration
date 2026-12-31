import { describe, expect, it } from "vitest";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { CheckThreadVisibleQuery } from "../../../src/core/task/queries/check-thread-visible/check-thread-visible.query.ts";
import { CheckThreadVisibleUseCase } from "../../../src/core/task/queries/check-thread-visible/check-thread-visible.use-case.ts";
import { aTask } from "../fakes/a-task.ts";

function setup() {
  const failure: { error?: Error } = {};
  const useCase = new CheckThreadVisibleUseCase(
    {
      execute: ({ thread }) =>
        thread === Task.threadOf("t_2") ? "task failed" : null,
    },
    {
      execute: ({ id }) => {
        if (failure.error) throw failure.error;
        if (id === "t_3") throw new TaskNotFoundError(id);
        return { task: aTask({ id }), events: [] };
      },
    },
  );
  const visible = (thread: string) =>
    useCase.execute(new CheckThreadVisibleQuery("external:x", thread));
  return { failure, visible };
}

describe("CheckThreadVisibleUseCase", () => {
  it("shows the thread of a live task the caller can get", () => {
    expect(setup().visible(Task.threadOf("t_1"))).toBe(true);
  });

  it("hides a thread that is not a task's", () => {
    expect(setup().visible("chat")).toBe(false);
  });

  it("hides the thread of an ended task", () => {
    expect(setup().visible(Task.threadOf("t_2"))).toBe(false);
  });

  it("hides the thread of a task the caller cannot get", () => {
    expect(setup().visible(Task.threadOf("t_3"))).toBe(false);
  });

  it("lets an error that is not a domain error through", () => {
    const { failure, visible } = setup();
    failure.error = new Error("disk gone");

    expect(() => visible(Task.threadOf("t_1"))).toThrow("disk gone");
  });
});
