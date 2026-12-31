import { expect, it } from "vitest";
import { ChargeTaskCommand } from "../../../src/core/task/commands/charge-task/charge-task.command.ts";
import { setup } from "./setup.ts";

it("adds the cost to the task and every task above it", () => {
  const s = setup();
  s.task("a");
  s.task("b", "working", { parentTaskId: "a" });
  s.charge.execute(new ChargeTaskCommand("task:b", 2));
  s.charge.execute(new ChargeTaskCommand("chat", 5));
  expect([s.tasks.get("a")?.costUsd, s.tasks.get("b")?.costUsd]).toEqual([
    2, 2,
  ]);
});
