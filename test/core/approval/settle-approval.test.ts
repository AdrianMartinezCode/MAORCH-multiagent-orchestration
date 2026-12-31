import { describe, expect, it } from "vitest";
import { RequestApprovalUseCase } from "../../../src/core/approval/commands/request-approval/request-approval.use-case.ts";
import { SettleApprovalCommand } from "../../../src/core/approval/commands/settle-approval/settle-approval.command.ts";
import { SettleApprovalUseCase } from "../../../src/core/approval/commands/settle-approval/settle-approval.use-case.ts";
import type { Approval } from "../../../src/core/approval/domain/model/approval.ts";
import {
  describeDecision,
  type GateResult,
} from "../../../src/core/gate/domain/model/gate-result.ts";
import { APPROVED_RULE } from "../../../src/core/gate/domain/model/approved-rule.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeIds } from "../fakes/fake-ids.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";

function setup() {
  let inside = false;
  const outside: string[] = [];
  class WatchedApprovals extends InMemoryApprovalRepository {
    override grantFor(agent: string, key: string) {
      if (!inside) outside.push("grantFor");
      return super.grantFor(agent, key);
    }
    override save(approval: Approval) {
      if (!inside) outside.push("save");
      super.save(approval);
    }
  }
  const approvals = new WatchedApprovals();
  const log: string[] = [];
  const unitOfWork: UnitOfWork = {
    run(work) {
      inside = true;
      const value = work();
      inside = false;
      log.push("committed");
      return value;
    },
  };
  const events = new RecordingEvents((e) => log.push(e.type));
  const useCase = new SettleApprovalUseCase(
    approvals,
    unitOfWork,
    new RequestApprovalUseCase(approvals, new FakeIds(), new FakeClock()),
    { keyOf: () => "k" },
    events,
  );
  const settle = (result: GateResult) =>
    useCase.execute(
      new SettleApprovalCommand(
        {
          agent: "worker",
          action: { kind: "send_message", to: "human", body: "hi" },
        },
        result,
        { action: "send_message", args: { to: "human" } },
        { id: "m7", thread: "chat" },
      ),
    );
  return { approvals, events, log, outside, settle };
}

const approved: GateResult = { decision: "allow", rule: APPROVED_RULE };
const ask: GateResult = { decision: "ask", rule: "r/1" };

describe("SettleApprovalUseCase", () => {
  it("uses the grant behind approved/0 and keeps the result", () => {
    const { approvals, events, settle } = setup();
    approvals.add(anApproval({ status: "approved" }));

    const settled = settle(approved);

    expect(settled).toStrictEqual({
      result: approved,
      text: describeDecision(approved),
    });
    expect(approvals.get("a1")?.status).toBe("used");
    expect(events.emitted).toEqual([]);
  });

  it("reads and spends the grant inside the unit of work", () => {
    const { approvals, log, outside, settle } = setup();
    approvals.add(anApproval({ status: "approved" }));

    settle(approved);

    // `save` checks nothing, so two processes could spend it twice otherwise.
    expect(outside).toEqual([]);
    expect(log).toEqual(["committed"]);
  });

  it("turns approved/0 without a grant back into a request", () => {
    const { approvals, settle } = setup();

    const settled = settle(approved);

    expect(settled).toStrictEqual({
      result: { decision: "ask", rule: APPROVED_RULE },
      text: "needs approval (request 00000001); end your turn, you will get a message when it is decided",
    });
    expect(approvals.pending()).toHaveLength(1);
  });

  it("records the request behind an ask and announces it after the commit", () => {
    const { approvals, events, log, settle } = setup();

    const settled = settle(ask);

    const approval = approvals.get("00000001");
    expect(approval).toMatchObject({
      agent: "worker",
      thread: "chat",
      messageId: "m7",
      action: "send_message",
      args: { to: "human" },
      key: "k",
      rule: "r/1",
      status: "pending",
    });
    expect(settled.text).toBe(
      "needs approval (request 00000001); end your turn, you will get a message when it is decided",
    );
    expect(events.emitted).toEqual([{ type: "approval_requested", approval }]);
    expect(log).toEqual(["committed", "approval_requested"]);
  });

  it("reuses the request of a repeated ask without a new event", () => {
    const { approvals, events, settle } = setup();
    const first = settle(ask);

    const again = settle(ask);

    expect(again.text).toBe(first.text);
    expect(approvals.pending()).toHaveLength(1);
    expect(events.emitted).toHaveLength(1);
  });

  it.each(["allow", "deny"] as const)("writes nothing for %s", (decision) => {
    const { approvals, events, settle } = setup();

    const settled = settle({ decision, rule: "r/1" });

    expect(settled.result).toStrictEqual({ decision, rule: "r/1" });
    expect(approvals.items).toEqual([]);
    expect(events.emitted).toEqual([]);
  });
});
