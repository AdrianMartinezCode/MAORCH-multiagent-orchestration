import { expect, it } from "vitest";
import { FailTaskRunCommand } from "../../../src/core/task/commands/fail-task-run/fail-task-run.command.ts";
import { setup } from "./setup.ts";

const arrange = (attempts: number) => {
  const s = setup();
  s.task("a");
  const m = s.message("a", { attempts });
  const timeout = () =>
    s.failRun.execute(new FailTaskRunCommand(m, "released", "slow", true));
  return { s, m, timeout };
};

it("tells the caller the task resumed after the first timeout", () => {
  const { s, timeout } = arrange(1);
  timeout();
  expect(s.tasks.get("a")?.state).toBe("working");
  expect(s.events.emitted).toHaveLength(1);
  const [first] = s.events.emitted;
  expect(first?.type === "message_queued" && first.message.body).toContain(
    "was resumed once",
  );
});

it("fails the task on the second timeout, emitting cancels before the notice", () => {
  const { s, timeout } = arrange(1);
  timeout();
  s.task("b", "working", { parentTaskId: "a" });
  s.message("b");
  s.message("a");
  s.events.emitted.length = 0;
  timeout();
  expect(s.tasks.get("a")?.error).toBe("timed out twice: slow");
  expect(s.events.emitted.map((e) => e.type)).toEqual([
    "thread_cancelled",
    "thread_cancelled",
    "message_queued",
  ]);
});

it("fails the message and the task on the last attempt", () => {
  const { s, m } = arrange(3);
  s.failRun.execute(new FailTaskRunCommand(m, "released", "boom"));
  expect(m.status).toBe("failed");
  expect(s.tasks.get("a")).toMatchObject({ state: "failed", error: "boom" });
});
