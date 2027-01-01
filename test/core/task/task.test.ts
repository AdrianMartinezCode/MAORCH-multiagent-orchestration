import { describe, expect, it } from "vitest";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { aTask } from "../fakes/a-task.ts";

const AT = "2030-01-01T00:00:00.000Z";

const fields = {
  id: "t_new",
  agent: "helper",
  requestedBy: "boss",
  input: "sub",
};

describe("Task.create", () => {
  it("returns a submitted task in its own thread, without absent optionals", () => {
    expect(Task.create(fields, AT)).toStrictEqual({
      ...fields,
      thread: "task:t_new",
      state: "submitted",
      costUsd: 0,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it("keeps every optional field given", () => {
    const optional = {
      parentTaskId: "t_parent",
      replyThread: "thread-7",
      cause: "m_1",
      budgetUsd: 3,
      workspace: "/repo",
      team: "team:dev" as const,
      effort: "high" as const,
      notifiesCaller: false,
    };
    expect(Task.create({ ...fields, ...optional }, AT)).toMatchObject(optional);
  });

  it.each(["", "  \n "])("refuses the empty input %j", (input) => {
    const create = () => Task.create({ ...fields, input }, AT);
    expect(create).toThrow(InvalidTaskError);
    expect(create).toThrow("input is empty");
  });
});

describe("Task.move", () => {
  it("returns the moved task, without changing the given one", () => {
    const task = aTask({ replyThread: "chat", budgetUsd: 3, costUsd: 1 });
    const before = { ...task };
    expect(Task.move(task, "completed", {}, AT)).toStrictEqual({
      ...before,
      state: "completed",
      updatedAt: AT,
    });
    expect(task).toStrictEqual(before);
  });

  it("returns null for a refused move", () => {
    const submitted = aTask({ state: "submitted" });
    const canceled = aTask({ state: "canceled" });
    expect(Task.move(submitted, "completed", {}, AT)).toBeNull();
    expect(Task.move(canceled, "working", {}, AT)).toBeNull();
  });

  it("sets a given result or error, and keeps the one not given", () => {
    const task = aTask({ result: "old result", error: "old error" });
    expect(
      Task.move(task, "completed", { result: "new result" }, AT),
    ).toMatchObject({ result: "new result", error: "old error" });
    expect(Task.move(task, "failed", { error: "new error" }, AT)).toMatchObject(
      { result: "old result", error: "new error" },
    );
  });
});
