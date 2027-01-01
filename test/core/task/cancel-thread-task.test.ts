import { expect, it } from "vitest";
import { CancelThreadTaskCommand } from "../../../src/core/task/commands/cancel-thread-task/cancel-thread-task.command.ts";
import { setup } from "./setup.ts";

it("cancels the task and its subtasks and tells the caller", () => {
  const s = setup();
  s.task("a");
  s.task("b", "working", { parentTaskId: "a" });
  s.message("b");
  const out = s.cancelThread.execute(new CancelThreadTaskCommand("task:a"));
  expect(s.tasks.get("a")?.error).toBe("canceled by the human");
  expect(out.map((c) => c.thread)).toEqual(["task:b"]);
  expect(
    s.events.emitted.map((e) =>
      e.type === "message_queued" ? e.message.to : undefined,
    ),
  ).toEqual(["boss"]);
});
