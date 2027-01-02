import { describe, expect, it } from "vitest";
import { FindPendingNoticesQuery } from "../../../src/core/subscription/queries/find-pending-notices/find-pending-notices.query.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { who, world } from "./setup.ts";

const find = (w: ReturnType<typeof world>) =>
  w.findPendingNotices.execute(new FindPendingNoticesQuery(who));

const lines = (w: ReturnType<typeof world>) =>
  find(w)?.notices.map((n) => n.line);

describe("FindPendingNotices", () => {
  it("is null for a session that follows nothing", () => {
    expect(find(world())).toBeNull();
  });

  it("tells milestones, then approvals, then questions of a followed task", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1");
    w.questions.add(aQuestion({ thread: "task:t_1", options: ["a", "b"] }));
    w.approvals.add(anApproval({ thread: "task:t_1", args: { to: "writer" } }));
    w.event("t_1", "submitted");
    w.event("t_1", "completed", { result: "done" });
    expect(find(w)).toEqual({
      notices: [
        {
          line: "[agentbus] [worker · t_1] submitted: do it",
          wakes: false,
        },
        {
          line: "[agentbus] [worker · t_1] completed: done · $0.00",
          wakes: true,
        },
        {
          line: "[agentbus] [worker · t_1] approval needed: send_message to writer (approval a1: decide_approval if the human granted it to you, otherwise the human decides on the page)",
          wakes: true,
        },
        {
          line: '[agentbus] [worker · t_1] asks the human: "which?"options: a | b (only the human answers: on the page at /tasks/t_1, or with pnpm cli answer q1; relay their answer with answer_question for them to confirm)',
          wakes: true,
        },
      ],
      next: { taskCursor: 2, told: ["a1", "q1"] },
      complete: true,
    });
  });

  it("says where the whole text of a cut question is", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1");
    w.questions.add(
      aQuestion({ thread: "task:t_1", question: "x".repeat(201) }),
    );
    expect(lines(w)).toEqual([
      expect.stringContaining(
        'x…" (cut: the whole question is in get_task t_1, pending_questions)',
      ),
    ]);
  });

  it("tells a trusted session to ask the human here", () => {
    const w = world({ trusted: true });
    w.task("t_1");
    w.follow("task:t_1");
    w.questions.add(aQuestion({ thread: "task:t_1" }));
    expect(lines(w)).toEqual([
      expect.stringMatching(
        /\(the human trusts this session: ask them here and relay their answer with answer_question q1, which reaches the agent at once; they can also answer on the page at \/tasks\/t_1 or with pnpm cli answer q1\)$/,
      ),
    ]);
  });

  it("tells only of the caller's own task trees", () => {
    const w = world();
    w.task("t_1");
    w.task("t_2", { requestedBy: "external:other" });
    w.task("t_3", { parentTaskId: "t_1", requestedBy: "worker" });
    w.follow("agent:worker");
    w.event("t_2", "failed", { error: "theirs" });
    w.event("t_3", "failed", { error: "mine" });
    w.approvals.add(anApproval({ thread: "task:t_2" }));
    w.questions.add(aQuestion({ thread: "chat" }));
    expect(lines(w)).toEqual(["[agentbus] [worker · t_3] failed: mine"]);
  });

  it("wakes on every milestone of a target followed at level all", () => {
    const w = world();
    w.task("t_1");
    w.follow("thread:task:t_1", "all");
    w.event("t_1", "submitted");
    expect(find(w)?.notices).toMatchObject([{ wakes: true }]);
  });

  it("adds the hints on the end of a task the caller created itself", () => {
    const w = world({ hints: ["rate it", "note it"] });
    w.task("t_1");
    w.task("t_2", { parentTaskId: "t_1", requestedBy: "worker" });
    w.follow("task:t_1");
    w.event("t_2", "failed", { error: "boom" });
    w.event("t_1", "submitted");
    w.event("t_1", "failed", { error: "boom" });
    expect(lines(w)).toEqual([
      "[agentbus] [worker · t_2] failed: boom",
      "[agentbus] [worker · t_1] submitted: do it",
      "[agentbus] [worker · t_1] failed: boom (rate it; note it)",
    ]);
  });

  it("skips what was told and forgets the ids no longer waiting", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1");
    w.approvals.add(anApproval({ thread: "task:t_1" }));
    w.subscriptions.advance(who, { taskCursor: 0, told: ["a1", "gone"] });
    expect(find(w)).toMatchObject({ notices: [], next: { told: ["a1"] } });
  });

  it("looks at 2000 events at a time and says when more are left", () => {
    const w = world();
    w.follow("agent:worker");
    w.backlog();
    expect(find(w)).toMatchObject({
      next: { taskCursor: 2000 },
      complete: false,
    });
  });
});
