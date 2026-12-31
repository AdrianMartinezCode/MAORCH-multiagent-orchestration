import { expect, it } from "vitest";
import { CancelSubtasksCommand } from "../../../src/core/task/commands/cancel-subtasks/cancel-subtasks.command.ts";
import { setup } from "./fakes.ts";

it("cancels every unfinished task below, with its messages", () => {
  const s = setup();
  s.task("a");
  s.task("b", "completed", { parentTaskId: "a" });
  s.task("c", "working", { parentTaskId: "b" });
  const m = s.message("c");
  const out = s.cancelSubtasks.execute(new CancelSubtasksCommand("a"));
  expect(out.map((t) => t.thread)).toEqual(["task:c"]);
  expect(s.tasks.get("c").error).toBe("canceled with task a");
  expect(s.tasks.get("b").state).toBe("completed");
  expect(m.status).toBe("cancelled");
  expect(s.messages).toHaveLength(1);
});
