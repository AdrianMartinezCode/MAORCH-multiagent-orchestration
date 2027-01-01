import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { FindAgentQuery } from "../../../src/core/agent/queries/find-agent/find-agent.query.ts";
import type { GrantApprovalCommand } from "../../../src/core/approval/commands/grant-approval/grant-approval.command.ts";
import { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import type { ListPendingApprovalsQuery } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { ChargeTaskCommand } from "../../../src/core/task/commands/charge-task/charge-task.command.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { NoteReviewRegistry } from "../../../src/features/feedback/commands/review-note/note-review.registry.ts";
import { ReviewNoteCommand } from "../../../src/features/feedback/commands/review-note/review-note.command.ts";
import { ReviewNoteUseCase } from "../../../src/features/feedback/commands/review-note/review-note.use-case.ts";
import type { FeedbackAction } from "../../../src/features/feedback/domain/model/feedback.ts";
import type {
  NoteReview,
  NoteReviewInput,
} from "../../../src/features/feedback/domain/model/note-review.ts";
import {
  type AmendMemory,
  refusalText,
} from "../../../src/features/feedback/domain/model/proposed-note.ts";
import type { NoteReviewerGateway } from "../../../src/features/feedback/ports/out/note-reviewer.gateway.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import {
  aTopic,
  clock,
  doneTask,
  FakeFeedbackRepository,
  FakePort,
  FakeRatedTopics,
  taskPorts,
  triageTask,
} from "./fakes.ts";

class FakeReviewer implements NoteReviewerGateway {
  readonly calls: NoteReviewInput[] = [];
  verdict: NoteReview["verdict"] = "accept";
  /** Runs while the review does. */
  during: () => Promise<void> | void = () => {};
  async review(input: NoteReviewInput): Promise<NoteReview> {
    this.calls.push(input);
    await this.during();
    return {
      verdict: this.verdict,
      reason: "because",
      model: "haiku",
      costUsd: 0.02,
    };
  }
}

const call = {
  agent: "curator",
  thread: Task.threadOf("t_triage"),
  messageId: "m_1",
  key: "k_1",
};

const note: AmendMemory = {
  kind: "amend_memory",
  feedbackId: "fb_00000001",
  op: "remember",
  scope: "role",
  topic: "ci",
  note: "run lint",
  agent: "worker",
};
const forget: AmendMemory = { ...note, op: "forget", note: "tests" };

const card = (key: string, args: Record<string, unknown> = {}): Approval =>
  Approval.create(
    { ...call, key, id: "a1", action: "amend_memory", args, rule: "r" },
    "2026-01-01T00:00:00.000Z",
  );

const review = (
  verdict: "accept" | "reject",
  text: string,
  op: "remember" | "forget" = "remember",
): FeedbackAction => ({
  kind: "review",
  op,
  scope: "role",
  topic: "ci",
  note: text,
  agent: "worker",
  verdict,
  reason: "too loose",
  model: "haiku",
  costUsd: null,
  task: "t_triage",
  at: "2026-01-01T00:00:00.000Z",
});

const setup = (
  opts: { reviewer?: false; spec?: AgentSpec | null; triage?: false } = {},
) => {
  const repo = new FakeFeedbackRepository();
  repo.seed(
    opts.triage === false
      ? {}
      : { status: "triaging", triageTaskId: "t_triage" },
  );
  const tasks = taskPorts(doneTask(), triageTask());
  const pending: Approval[] = [];
  const topics = new FakeRatedTopics([aTopic("ci", ["run tests"])]);
  const reviewer = new FakeReviewer();
  const grant = new FakePort((c: GrantApprovalCommand) =>
    Approval.create({ ...c.request, id: "a2" }, "2026-01-01T00:00:00.000Z"),
  );
  const charge = new FakePort((_c: ChargeTaskCommand): void => {});
  const spec = opts.spec === undefined ? anAgentSpec() : opts.spec;
  const useCase = new ReviewNoteUseCase(
    repo,
    new FakePort((_q: ListPendingApprovalsQuery) => pending),
    grant,
    new FakePort((_q: FindAgentQuery) => spec),
    tasks.findThreadTask,
    tasks.findTaskChain,
    charge,
    topics,
    opts.reviewer === false ? undefined : reviewer,
    new ImmediateUnitOfWork(),
    clock,
    new NoteReviewRegistry(),
  );
  const propose = (action: AmendMemory = note) =>
    useCase.execute(new ReviewNoteCommand(action, call, "/mem"));
  const seedActions = (...actions: FeedbackAction[]) => {
    for (const a of actions) repo.addAction("fb_00000001", a);
  };
  const recorded = () => repo.get("fb_00000001")?.actions ?? [];
  return {
    ...{ repo, tasks, pending, topics, reviewer, grant, charge },
    ...{ propose, seedActions, recorded },
  };
};

const none = { answer: "none" };
const refused = (text: string) => ({ answer: "refused", text });

describe("ReviewNoteUseCase", () => {
  it("says nothing for unknown feedback or one with no triage task", async () => {
    const { propose } = setup({ triage: false });
    expect(await propose()).toEqual(none);
    expect(await propose({ ...note, feedbackId: "fb_none" })).toEqual(none);
  });

  it("says nothing when the same call already waits for the human", async () => {
    const { pending, reviewer, propose } = setup();
    pending.push(card("k_1"));
    expect(await propose()).toEqual(none);
    expect(reviewer.calls).toEqual([]);
  });

  it("refuses a forget that does not match exactly one note", async () => {
    const { propose } = setup();
    expect(await propose({ ...forget, note: "deploy" })).toEqual(
      refused(refusalText.notOneNote("deploy", 0, "ci")),
    );
  });

  it("refuses a forget of a note already pending under another fragment", async () => {
    const { pending, propose } = setup();
    const { kind, ...args } = { ...forget, note: "run" };
    pending.push(card("k_other", args));
    expect(await propose(forget)).toEqual(
      refused(refusalText.alreadyAsked("a1", "run")),
    );
  });

  it("refuses a note rejected before", async () => {
    const { seedActions, reviewer, propose } = setup();
    seedActions(review("reject", "run lint"));
    expect(await propose()).toEqual(
      refused(refusalText.rejected("worker", "too loose", 1)),
    );
    expect(reviewer.calls).toEqual([]);
  });

  it("refuses a note written and accepted before", async () => {
    const { seedActions, propose } = setup();
    seedActions(review("accept", "run lint"), {
      kind: "memory",
      op: "remember",
      agent: "worker",
      scope: "role",
      topic: "ci",
      note: "run lint",
      by: "curator",
      at: "2026-01-01T00:00:00.000Z",
    });
    expect(await propose()).toEqual(refused("already saved"));
  });

  it("says nothing for a note reviewed before", async () => {
    const { seedActions, reviewer, propose } = setup();
    seedActions(review("accept", "run lint"));
    expect(await propose()).toEqual(none);
    expect(reviewer.calls).toEqual([]);
  });

  it("refuses a new note after 3 rejections", async () => {
    const { seedActions, propose } = setup();
    seedActions(
      review("reject", "a"),
      review("reject", "b"),
      review("reject", "c"),
    );
    expect(await propose()).toEqual(
      refused(
        "error: 3 notes were already rejected in this task; resolve the feedback instead",
      ),
    );
  });

  it("says nothing with no reviewer", async () => {
    const { propose } = setup({ reviewer: false });
    expect(await propose()).toEqual(none);
  });

  it("says nothing when the rated agent is gone", async () => {
    const { propose, reviewer } = setup({ spec: null });
    expect(await propose()).toEqual(none);
    expect(reviewer.calls).toEqual([]);
  });

  it("refuses while a review of this feedback runs", async () => {
    const { reviewer, propose } = setup();
    let release = () => {};
    reviewer.during = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    const first = propose();
    expect(await propose({ ...note, note: "other" })).toEqual(
      refused(refusalText.underReview),
    );
    release();
    await first;
  });

  it("refuses a new topic with no description", async () => {
    const { propose } = setup();
    expect(await propose({ ...note, topic: "db" })).toEqual(
      refused(refusalText.newTopic("db")),
    );
  });

  it("records and charges, but refuses, when the task ended during the review", async () => {
    const { tasks, reviewer, charge, grant, recorded, propose } = setup();
    reviewer.during = () => {
      tasks.byId.set("t_triage", triageTask({ state: "completed" }));
    };
    expect(await propose()).toEqual(refused(refusalText.taskEnded("t_triage")));
    expect(recorded()).toMatchObject([{ kind: "review", verdict: "accept" }]);
    expect(charge.calls).toMatchObject([
      { thread: Task.threadOf("t_triage"), costUsd: 0.02 },
    ]);
    expect(grant.calls).toEqual([]);
  });

  it("refuses a note the agent rejects", async () => {
    const { reviewer, recorded, grant, propose } = setup();
    reviewer.verdict = "reject";
    expect(await propose()).toEqual(
      refused(refusalText.rejected("worker", "because", 1)),
    );
    expect(recorded()).toMatchObject([{ verdict: "reject" }]);
    expect(grant.calls).toEqual([]);
  });

  it("refuses a forget whose match changed during the review", async () => {
    const { topics, reviewer, grant, propose } = setup();
    reviewer.during = () => {
      topics.role = [aTopic("ci", ["run all tests"])];
    };
    expect(await propose(forget)).toEqual(
      refused(refusalText.changed("tests")),
    );
    expect(grant.calls).toEqual([]);
  });

  it("grants an accepted note", async () => {
    const { grant, recorded, propose } = setup();
    expect(await propose()).toEqual({ answer: "granted" });
    const { kind, ...args } = note;
    expect(grant.calls).toMatchObject([
      {
        caller: "worker",
        request: {
          ...call,
          action: "amend_memory",
          args,
          rule: "amend_memory/4",
        },
        reason: "because",
      },
    ]);
    expect(recorded()).toMatchObject([
      { kind: "review", note: "run lint", task: "t_triage", costUsd: 0.02 },
    ]);
  });

  for (const verdict of ["unsure", "failed"] as const) {
    it(`leaves the human to decide on a ${verdict} review`, async () => {
      const { reviewer, grant, propose } = setup();
      reviewer.verdict = verdict;
      expect(await propose()).toEqual({
        answer: "unsure",
        review: { by: "worker", verdict, reason: "because" },
      });
      expect(grant.calls).toEqual([]);
    });
  }
});
