import { expect, it } from "vitest";
import { StartTaskRunCommand } from "../../../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { setup } from "./fakes.ts";

it("marks the task working and records the run, unless it awaits input", () => {
  const s = setup();
  s.task("a", "submitted");
  s.task("b", "input-required");
  s.start.execute(new StartTaskRunCommand(s.message("a")));
  s.start.execute(new StartTaskRunCommand(s.message("b")));
  expect(s.tasks.get("a").state).toBe("working");
  expect(s.tasks.get("b").state).toBe("input-required");
  expect(s.log.map((e) => e.type)).toEqual(["run.started", "run.started"]);
});
