import { expect, it } from "vitest";
import { CancelThreadTaskCommand } from "../../../src/core/task/commands/cancel-thread-task/cancel-thread-task.command.ts";
import { setup } from "./setup.ts";

it("cancels the task and its subtasks and returns the caller's notice unpublished", () => {
  const s = setup();
  s.task("a");
  s.task("b", "working", { parentTaskId: "a" });
  s.message("b");
  const out = s.cancelThread.execute(new CancelThreadTaskCommand("task:a"));
  expect(s.tasks.get("a")?.error).toBe("canceled by the human");
  expect(out.subtasks.map((c) => c.thread)).toEqual(["task:b"]);
  expect(out.notice?.to).toBe("boss");
  expect(s.events.emitted).toEqual([]);
});

it("returns no notice and no subtasks for a thread that is not a task's", () => {
  const s = setup();
  expect(
    s.cancelThread.execute(new CancelThreadTaskCommand("chat")),
  ).toStrictEqual({ notice: null, subtasks: [] });
});
