import { expect, it } from "vitest";
import { SettleTaskRunCommand } from "../../../src/core/task/commands/settle-task-run/settle-task-run.command.ts";
import { setup } from "./fakes.ts";

const run = (
  arrange: (s: ReturnType<typeof setup>) => void,
  agent = "worker",
) => {
  const s = setup();
  s.task("a");
  const trigger = s.message("a", { status: "done" });
  arrange(s);
  const out = s.settle.execute(
    new SettleTaskRunCommand(trigger, agent, " answer "),
  );
  return { s, out, state: s.tasks.get("a").state };
};

it("completes a quiet thread with its agent's output", () => {
  const { s, out } = run(() => {});
  expect(s.tasks.get("a")).toMatchObject({
    state: "completed",
    result: "answer",
  });
  expect(out.notice?.to).toBe("boss");
});

it("leaves a held task working", () => {
  expect(run((s) => s.held.add("a")).state).toBe("working");
});

it("leaves a task with a pending question working", () => {
  const { state } = run((s) =>
    s.waits.questions.push({ thread: "task:a", status: "pending" }),
  );
  expect(state).toBe("working");
});

it("leaves a task with an open subtask working", () => {
  const { state } = run((s) => s.task("b", "working", { parentTaskId: "a" }));
  expect(state).toBe("working");
});

it("fails a thread another agent's turn ended, dismissing waits only", () => {
  const { s, out, state } = run(
    (s) => s.waits.approvals.push({ thread: "task:a", status: "approved" }),
    "helper",
  );
  expect(state).toBe("failed");
  expect(s.waits.approvals[0].status).toBe("dismissed");
  expect(out.ended.map((e) => e.ids)).toEqual([[]]);
  expect(s.messages[0].status).toBe("done");
});
