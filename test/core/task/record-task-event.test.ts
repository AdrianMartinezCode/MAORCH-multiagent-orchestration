import { expect, it } from "vitest";
import { RecordTaskEventCommand } from "../../../src/core/task/commands/record-task-event/record-task-event.command.ts";
import { RecordTaskEventUseCase } from "../../../src/core/task/commands/record-task-event/record-task-event.use-case.ts";
import { setup } from "./setup.ts";

it("appends the event to the task with its type and data", () => {
  const s = setup();
  s.task("a");
  new RecordTaskEventUseCase(s.tasks).execute(
    new RecordTaskEventCommand("a", "subagent.started", { agent: "scout" }),
  );
  expect(
    s.tasks.appended.map(({ taskId, type, data }) => ({ taskId, type, data })),
  ).toEqual([
    { taskId: "a", type: "subagent.started", data: { agent: "scout" } },
  ]);
});

it("appends an event given no data with empty data", () => {
  const s = setup();
  s.task("a");
  new RecordTaskEventUseCase(s.tasks).execute(
    new RecordTaskEventCommand("a", "run.started"),
  );
  expect(s.tasks.appended.map(({ data }) => data)).toStrictEqual([{}]);
});
