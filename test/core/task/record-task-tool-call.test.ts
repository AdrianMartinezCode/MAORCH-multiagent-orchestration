import { expect, it } from "vitest";
import { RecordTaskToolCallCommand } from "../../../src/core/task/commands/record-task-tool-call/record-task-tool-call.command.ts";
import { setup } from "./fakes.ts";

it("stores a tool call made in a task's thread as tool.called", () => {
  const s = setup();
  s.task("a");
  const call = { id: "c1", name: "read", input: {} } as any;
  s.record.execute(
    new RecordTaskToolCallCommand(s.message("a").id, "worker", call),
  );
  expect(s.log).toEqual([
    {
      taskId: "a",
      type: "tool.called",
      data: { agent: "worker", name: "read" },
    },
  ]);
});
