import { describe, expect, it } from "vitest";
import { DecideApprovalCommand } from "../../../src/core/approval/commands/decide-approval/decide-approval.command.ts";
import { DecideApprovalUseCase } from "../../../src/core/approval/commands/decide-approval/decide-approval.use-case.ts";
import { ApprovalNotFoundError } from "../../../src/core/approval/domain/errors/approval-not-found.error.ts";
import { ApprovalNotPendingError } from "../../../src/core/approval/domain/errors/approval-not-pending.error.ts";
import { ApprovalStaleError } from "../../../src/core/approval/domain/errors/approval-stale.error.ts";
import { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import type { Caller } from "../../../src/core/domain/caller.ts";
import type { EndedThread } from "../../../src/core/message/domain/model/ended-thread.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { aMessage } from "../fakes/a-message.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";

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
  const useCase = new DecideApprovalUseCase(
    approvals,
    messages,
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
      const { decide } = setup();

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
});
