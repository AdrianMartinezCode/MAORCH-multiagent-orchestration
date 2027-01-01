import { describe, expect, it } from "vitest";
import { DecideApprovalCommand } from "../../../src/core/approval/commands/decide-approval/decide-approval.command.ts";
import { DecideApprovalUseCase } from "../../../src/core/approval/commands/decide-approval/decide-approval.use-case.ts";
import { ApprovalNotFoundError } from "../../../src/core/approval/domain/errors/approval-not-found.error.ts";
import { ApprovalNotPendingError } from "../../../src/core/approval/domain/errors/approval-not-pending.error.ts";
import { ApprovalStaleError } from "../../../src/core/approval/domain/errors/approval-stale.error.ts";
import { ApprovalsNotGrantedError } from "../../../src/core/approval/domain/errors/approvals-not-granted.error.ts";
import { PendingApprovalNotFoundError } from "../../../src/core/approval/domain/errors/pending-approval-not-found.error.ts";
import { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import { CheckApprovalGrantUseCase } from "../../../src/core/approval/queries/check-approval-grant/check-approval-grant.use-case.ts";
import { ListApprovalsUseCase } from "../../../src/core/approval/queries/list-approvals/list-approvals.use-case.ts";
import { FindExternalCallerUseCase } from "../../../src/core/external-caller/queries/find-external-caller/find-external-caller.use-case.ts";
import type { EndedThread } from "../../../src/core/message/domain/model/ended-thread.ts";
import { FindMessageUseCase } from "../../../src/core/message/queries/find-message/find-message.use-case.ts";
import type { Caller } from "../../../src/core/shared/caller.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { CheckThreadVisibleUseCase } from "../../../src/core/task/queries/check-thread-visible/check-thread-visible.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aTask } from "../fakes/a-task.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const ended: EndedThread & { why: string } = {
  thread: "chat",
  ids: [],
  approvals: [],
  questions: [],
  why: "task failed",
};

function setup(over: Partial<Approval> = {}) {
  const log: string[] = [];
  let inside = false;
  const outside: string[] = [];
  const track = (what: string) => {
    if (!inside) outside.push(what);
  };
  class TrackedApprovals extends InMemoryApprovalRepository {
    override get(id: string) {
      track("get");
      return super.get(id);
    }
    override save(approval: Approval) {
      track("save");
      super.save(approval);
    }
  }
  const approvals = new TrackedApprovals();
  const approval = anApproval({ args: { to: "human" }, ...over });
  approvals.add(approval);
  const messages = new InMemoryMessageQueue();
  messages.messages.push(aMessage({ id: "m1", hops: 3 }));
  const unitOfWork: UnitOfWork = {
    run(work) {
      inside = true;
      try {
        const value = work();
        log.push("committed");
        return value;
      } finally {
        inside = false;
      }
    },
  };
  const clock = new FakeClock();
  clock.time = Date.parse("2030-01-02T00:00:00.000Z");
  const events = new RecordingEvents((e) => log.push(e.type));
  const stale: { answer: (EndedThread & { why: string }) | null } = {
    answer: null,
  };
  const asked: string[] = [];
  const announced: EndedThread[][] = [];
  const granted = new Set(["x"]);
  const grantAsked: Caller[] = [];
  const checkGrant = new CheckApprovalGrantUseCase(
    new FindExternalCallerUseCase({
      get: (name) => ({
        name,
        canApprove: granted.has(name),
        trustsAnswers: false,
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
    }),
  );
  // The caller's trees hold every task but t_other.
  const listApprovals = new ListApprovalsUseCase(
    { execute: () => approvals.pending() },
    new CheckThreadVisibleUseCase(
      { execute: () => null },
      {
        execute: ({ id }) => {
          if (id === "t_other") throw new TaskNotFoundError(id);
          return { task: aTask({ id }), events: [] };
        },
      },
    ),
    { execute: () => true },
  );
  const listAsked: (Caller | undefined)[] = [];
  const useCase = new DecideApprovalUseCase(
    approvals,
    new FindMessageUseCase(messages),
    sendMessageInto(messages),
    unitOfWork,
    {
      execute: ({ thread }) => {
        asked.push(thread);
        return stale.answer;
      },
    },
    {
      execute: (command) => {
        log.push("announced");
        announced.push([...command.ended]);
      },
    },
    clock,
    events,
    {
      execute: (query) => {
        grantAsked.push(query.caller);
        return checkGrant.execute(query);
      },
    },
    {
      execute: (query) => {
        listAsked.push(query.caller);
        return listApprovals.execute(query);
      },
    },
  );
  const decide = (
    approve: boolean,
    reason?: string,
    caller: Caller = "human",
    id = "a1",
  ) => useCase.execute(new DecideApprovalCommand(caller, id, approve, reason));
  return {
    approvals,
    approval,
    messages,
    events,
    log,
    outside,
    stale,
    asked,
    announced,
    granted,
    grantAsked,
    listAsked,
    decide,
  };
}

const summary = Approval.summarize({
  action: "send_message",
  args: { to: "human" },
});

describe("DecideApprovalUseCase", () => {
  it("approves a pending approval with who and when", () => {
    const { approvals, decide } = setup();

    const { approval } = decide(true);

    expect(approval).toMatchObject({
      status: "approved",
      decidedBy: "human",
      decidedAt: "2030-01-02T00:00:00.000Z",
    });
    expect(approvals.items[0]).toStrictEqual(approval);
  });

  it("replies to the agent in the thread of the request", () => {
    const { messages, decide } = setup();

    const { message } = decide(true);

    expect(message).toMatchObject({
      thread: "chat",
      from: "human",
      to: "worker",
      kind: "reply",
      replyTo: "m1",
      cause: "m1",
      hops: 3,
      body: `Approved: ${summary} (request a1). Retry it now.`,
    });
    expect(messages.messages).toHaveLength(2);
  });

  it("uses 0 hops when the trigger message is gone", () => {
    const { decide } = setup({ messageId: "gone" });

    expect(decide(true).message.hops).toBe(0);
  });

  it.each([
    [
      true,
      undefined,
      "human",
      `Approved: ${summary} (request a1). Retry it now.`,
    ],
    [
      false,
      "no way",
      "human",
      `Rejected: ${summary} (request a1): no way. Do not retry it.`,
    ],
    [
      false,
      undefined,
      "human",
      `Rejected: ${summary} (request a1). Do not retry it.`,
    ],
    [
      true,
      undefined,
      "external:x",
      `Approved by external:x: ${summary} (request a1). Retry it now.`,
    ],
    [
      false,
      undefined,
      "external:x",
      `Rejected by external:x: ${summary} (request a1). Do not retry it.`,
    ],
  ] as const)(
    "words the message for approve=%s reason=%s by %s",
    (approve, reason, caller, body) => {
      // A task thread: an outside caller is shown no other.
      const { decide } = setup({ thread: Task.threadOf("t_1") });

      const decided = decide(approve, reason, caller);

      expect(decided.message.body).toBe(body);
      expect(decided.approval.status).toBe(approve ? "approved" : "rejected");
    },
  );

  it("publishes the decision then the message, after the commit", () => {
    const { events, log, decide } = setup();

    const { approval, message } = decide(true);

    expect(events.emitted).toEqual([
      { type: "approval_decided", approval },
      { type: "message_queued", message },
    ]);
    expect(log).toEqual(["committed", "approval_decided", "message_queued"]);
  });

  it("reads and saves inside the unit of work", () => {
    const { outside, decide } = setup();

    decide(true);

    expect(outside).toEqual([]);
  });

  it("throws for an unknown id", () => {
    const { decide } = setup();

    expect(() => decide(true, undefined, "human", "nope")).toThrow(
      ApprovalNotFoundError,
    );
  });

  it("refuses an approval that is not pending, without asking about staleness", () => {
    const { messages, asked, decide } = setup({ status: "used" });

    expect(() => decide(true)).toThrow(ApprovalNotPendingError);
    expect(() => decide(true)).toThrow("approval a1 is used, not pending");
    expect(messages.messages).toHaveLength(1);
    expect(asked).toEqual([]);
  });

  it("commits and announces an ended task before refusing as stale", () => {
    const { messages, stale, asked, announced, log, decide } = setup();
    stale.answer = ended;

    expect(() => decide(true)).toThrow(ApprovalStaleError);
    expect(asked).toEqual(["chat"]);
    expect(log).toEqual(["committed", "announced"]);
    expect(announced).toEqual([[ended]]);
    expect(messages.messages).toHaveLength(1);
  });

  it("words the stale refusal with why the task ended", () => {
    const { stale, decide } = setup();
    stale.answer = ended;

    expect(() => decide(true)).toThrow(
      "approval a1 belongs to an ended task (task failed); dismissed",
    );
  });

  it("decides only once", () => {
    const { messages, decide } = setup();
    decide(true);

    expect(() => decide(true)).toThrow(ApprovalNotPendingError);
    expect(messages.messages).toHaveLength(2);
  });

  it("refuses a caller without the grant", () => {
    const { approvals, approval, messages, events, granted, decide } = setup({
      thread: Task.threadOf("t_1"),
    });
    granted.clear();

    expect(() => decide(true, undefined, "external:x")).toThrow(
      ApprovalsNotGrantedError,
    );
    expect(approvals.items).toStrictEqual([approval]);
    expect(messages.messages).toHaveLength(1);
    expect(events.emitted).toEqual([]);
  });

  it("refuses a caller without the grant before an unknown id", () => {
    const { granted, decide } = setup();
    granted.clear();

    expect(() => decide(true, undefined, "external:x", "nope")).toThrow(
      ApprovalsNotGrantedError,
    );
  });

  it.each([
    ["an unknown id", "nope", {}],
    ["another tree's approval", "a1", { thread: Task.threadOf("t_other") }],
    ["an already decided approval", "a1", { status: "approved" }],
  ] as const)("refuses a granted caller %s as not found", (_, id, over) => {
    const t = setup({ thread: Task.threadOf("t_1"), ...over });
    const before = structuredClone(t.approvals.items);

    expect(() => t.decide(true, undefined, "external:x", id)).toThrow(
      PendingApprovalNotFoundError,
    );
    expect(t.approvals.items).toStrictEqual(before);
    expect(t.messages.messages).toHaveLength(1);
    expect(t.asked).toEqual([]);
    expect(t.announced).toEqual([]);
    expect(t.events.emitted).toEqual([]);
  });

  it("reads the grant on every call", () => {
    const thread = Task.threadOf("t_1");
    const { approvals, granted, decide } = setup({ thread });
    approvals.add(anApproval({ id: "a2", thread }));
    decide(true, undefined, "external:x");
    granted.clear();

    expect(() => decide(true, undefined, "external:x", "a2")).toThrow(
      ApprovalsNotGrantedError,
    );
    expect(approvals.get("a2")?.status).toBe("pending");
  });

  it("lets a granted caller decide what it is shown, asking both", () => {
    const t = setup({ thread: Task.threadOf("t_1") });

    const { approval } = t.decide(true, undefined, "external:x");

    expect(approval).toMatchObject({
      status: "approved",
      decidedBy: "external:x",
    });
    expect(t.grantAsked).toEqual(["external:x"]);
    expect(t.listAsked).toEqual(["external:x"]);
  });

  it("asks neither the grant nor the list for the human", () => {
    const { grantAsked, listAsked, decide } = setup();

    decide(true);

    expect(grantAsked).toEqual([]);
    expect(listAsked).toEqual([]);
  });
});
