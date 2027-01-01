import { expect, it } from "vitest";
import { FailTaskCommand } from "../../../src/core/task/commands/fail-task/fail-task.command.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { setup } from "./setup.ts";

it("fails the task, ends its thread and tells the caller", () => {
  const s = setup();
  const task = s.task("a");
  const m = s.message("a");
  const out = s.fail.execute(new FailTaskCommand(task, "broke"));
  expect(s.tasks.get("a")).toMatchObject({ state: "failed", error: "broke" });
  // The queue marks a cancelled message `failed`, with why.
  expect(m).toMatchObject({ status: "failed", lastError: "broke" });
  expect(out.ended.map((e) => e.ids)).toEqual([[m.id]]);
  expect(out.notice?.to).toBe("boss");
});

it("keeps the messages and dismisses the waits with keepMessages", () => {
  const s = setup();
  const task = s.task("a");
  const m = s.message("a");
  s.approvals.items.push(anApproval({ thread: "task:a", status: "approved" }));
  const out = s.fail.execute(new FailTaskCommand(task, "broke", true));
  expect(m.status).toBe("queued");
  expect(s.approvals.items[0]).toMatchObject({
    status: "rejected",
    reason: "dismissed after approval: broke",
    decidedBy: "human",
  });
  expect(out.ended[0]?.ids).toEqual([]);
});
