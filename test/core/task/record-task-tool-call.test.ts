import { expect, it } from "vitest";
import { RecordTaskToolCallCommand } from "../../../src/core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import { setup } from "./setup.ts";

it("stores a tool call made in a task's thread as tool.called", () => {
  const s = setup();
  s.task("a");
  const call = { id: "c1", name: "read", args: {} };
  s.record.execute(
    new RecordTaskToolCallCommand(s.message("a").id, "worker", call),
  );
  expect(
    s.tasks.appended.map(({ taskId, type, data }) => ({ taskId, type, data })),
  ).toEqual([
    {
      taskId: "a",
      type: "tool.called",
      data: { agent: "worker", name: "read" },
    },
  ]);
});
