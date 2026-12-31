import { describe, expect, it } from "vitest";
import { ListSubscriptionsQuery } from "../../../src/core/subscription/queries/list-subscriptions/list-subscriptions.query.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { who, world } from "./setup.ts";

const list = (w: ReturnType<typeof world>) =>
  w.listSubscriptions.execute(new ListSubscriptionsQuery(who));

describe("ListSubscriptions", () => {
  it("is empty for a session that follows nothing", () => {
    const w = world();
    w.task("t_1", { state: "input-required" });
    expect(list(w)).toEqual({ subscriptions: [], waiting: [] });
  });

  it("lists what waits in the followed own trees: tasks, approvals, questions", () => {
    const w = world();
    w.task("t_1", { state: "input-required" });
    w.task("t_2", { state: "input-required", requestedBy: "external:other" });
    const sub = w.follow("agent:worker");
    w.questions.add(aQuestion({ thread: "task:t_1" }));
    w.approvals.add(anApproval({ thread: "task:t_1", args: { to: "writer" } }));
    w.approvals.add(anApproval({ id: "a2", thread: "task:t_2" }));
    w.subscriptions.advance(who, { taskCursor: 0, told: ["a1", "q1"] });
    expect(list(w)).toEqual({
      subscriptions: [sub],
      waiting: [
        "task t_1 (worker) asks a question: get_task, then reply_task",
        "approval a1 (worker): send_message to writer",
        "question q1 to the human (worker): which?",
      ],
    });
  });
});
