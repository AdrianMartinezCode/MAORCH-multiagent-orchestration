import { describe, expect, it } from "vitest";
import { DeliverNoticesCommand } from "../../../src/core/subscription/commands/deliver-notices/deliver-notices.command.ts";
import { FindPendingNoticesQuery } from "../../../src/core/subscription/queries/find-pending-notices/find-pending-notices.query.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { who, world } from "./setup.ts";

const deliver = (w: ReturnType<typeof world>) =>
  w.deliverNotices.execute(new DeliverNoticesCommand(who));

const count = (calls: string[], name: string) =>
  calls.filter((c) => c === name).length;

/** One followed root task with several events, an approval and a question. */
function busyTask() {
  const w = world();
  w.task("t_1");
  w.follow("task:t_1");
  w.event("t_1", "submitted");
  w.event("t_1", "working");
  w.event("t_1", "input-required", { question: "how?" });
  w.approvals.add(anApproval({ thread: "task:t_1" }));
  w.questions.add(aQuestion({ thread: "task:t_1" }));
  return w;
}

describe("DeliverNotices", () => {
  it("tells each notice once", () => {
    const w = busyTask();
    expect(deliver(w)).toHaveLength(5);
    expect(deliver(w)).toEqual([]);
    w.event("t_1", "working");
    expect(deliver(w)).toEqual(["[agentbus] [worker · t_1] working"]);
  });

  it("drops an ended task's subscription after its last notice, no other", () => {
    const w = world();
    w.task("t_1", { state: "completed" });
    w.task("t_2");
    w.follow("task:t_1");
    w.follow("task:t_2");
    w.follow("agent:worker");
    w.event("t_1", "completed", { result: "done" });
    expect(deliver(w)).toEqual([
      "[agentbus] [worker · t_1] completed: done · $0.00",
    ]);
    expect(w.followed()).toEqual(["task:t_2", "agent:worker"]);
  });

  it("keeps an ended task's subscription while events are left to look at", () => {
    const w = world();
    w.task("t_1", { state: "completed" });
    w.follow("task:t_1");
    w.backlog();
    deliver(w);
    expect(w.followed()).toEqual(["task:t_1"]);
    deliver(w);
    expect(w.followed()).toEqual([]);
  });

  it("reads only subscriptions for a session that follows nothing", () => {
    const w = world();
    w.task("t_1");
    w.event("t_1", "submitted");
    expect(deliver(w)).toEqual([]);
    expect(w.calls.toSorted()).toEqual([
      "subscriptions.list",
      "subscriptions.state",
    ]);
  });

  it("finds pending notices with one chain read per task, and no task get", () => {
    const w = busyTask();
    w.findPendingNotices.execute(new FindPendingNoticesQuery(who));
    expect(count(w.calls, "tasks.chain")).toBe(1);
    expect(count(w.calls, "tasks.get")).toBe(0);
  });

  it("reads one chain more per delivery to clean up its task subscription", () => {
    const w = busyTask();
    deliver(w);
    expect(count(w.calls, "tasks.chain")).toBe(2);
    w.calls.length = 0;
    w.event("t_1", "working");
    deliver(w);
    expect(count(w.calls, "tasks.chain")).toBe(2);
    expect(count(w.calls, "tasks.get")).toBe(0);
  });
});
