import { describe, expect, it } from "vitest";
import { GrantApprovalCommand } from "../../../src/core/approval/commands/grant-approval/grant-approval.command.ts";
import { GrantApprovalUseCase } from "../../../src/core/approval/commands/grant-approval/grant-approval.use-case.ts";
import { RequestApprovalUseCase } from "../../../src/core/approval/commands/request-approval/request-approval.use-case.ts";
import type { NewApproval } from "../../../src/core/approval/domain/model/approval.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeIds } from "../fakes/fake-ids.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

const request: NewApproval = {
  agent: "worker",
  thread: "chat",
  messageId: "m1",
  action: "send_message",
  args: { to: "human" },
  key: "k",
  rule: "r",
};

function setup() {
  const approvals = new InMemoryApprovalRepository();
  const clock = new FakeClock();
  clock.time = Date.parse("2030-01-02T00:00:00.000Z");
  const useCase = new GrantApprovalUseCase(
    approvals,
    new RequestApprovalUseCase(approvals, new FakeIds(), clock),
    clock,
  );
  const grant = () =>
    useCase.execute(new GrantApprovalCommand("human", request, "go ahead"));
  return { approvals, grant };
}

const decided = {
  status: "approved",
  decidedBy: "human",
  decidedAt: "2030-01-02T00:00:00.000Z",
  reason: "go ahead",
};

describe("GrantApprovalUseCase", () => {
  it("stores a new approved approval with who and why", () => {
    const { approvals, grant } = setup();

    const approval = grant();

    expect(approval).toMatchObject({ ...request, ...decided, id: "00000001" });
    expect(approvals.items).toStrictEqual([approval]);
  });

  it("approves the thread's pending request for the same agent and key", () => {
    const { approvals, grant } = setup();
    approvals.add(anApproval({ ...request, id: "a1" }));

    const approval = grant();

    expect(approval).toMatchObject({ ...decided, id: "a1" });
    expect(approvals.items).toStrictEqual([approval]);
  });
});
