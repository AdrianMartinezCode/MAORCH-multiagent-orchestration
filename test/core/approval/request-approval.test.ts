import { describe, expect, it } from "vitest";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { RequestApprovalCommand } from "../../../src/core/approval/commands/request-approval/request-approval.command.ts";
import { RequestApprovalUseCase } from "../../../src/core/approval/commands/request-approval/request-approval.use-case.ts";
import type { NewApproval } from "../../../src/core/approval/domain/model/approval.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeIds } from "../fakes/fake-ids.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";

const newApproval: NewApproval = {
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
  const useCase = new RequestApprovalUseCase(approvals, new FakeIds(), clock);
  const request = (over: Partial<NewApproval> = {}) =>
    useCase.execute(new RequestApprovalCommand({ ...newApproval, ...over }));
  return { approvals, request };
}

describe("RequestApprovalUseCase", () => {
  it("stores a new pending approval with its id and time", () => {
    const { approvals, request } = setup();

    const result = request();

    const expected = {
      ...newApproval,
      id: "00000001",
      status: "pending",
      createdAt: "2030-01-02T00:00:00.000Z",
    };
    expect(result).toStrictEqual({ approval: expected, created: true });
    expect(approvals.get("00000001")).toStrictEqual(expected);
  });

  it("returns the pending one for the same agent, key and thread", () => {
    const { approvals, request } = setup();
    const first = request();

    const again = request({ messageId: "m2" });

    expect(again).toStrictEqual({ approval: first.approval, created: false });
    expect(approvals.pending()).toHaveLength(1);
    // No id was taken for the repeat.
    expect(request({ key: "k2" }).approval.id).toBe("00000002");
  });

  it.each([{ thread: "else" }, { agent: "other" }, { key: "k2" }])(
    "creates a new one for %o",
    (over) => {
      const { request } = setup();
      request();

      expect(request(over)).toMatchObject({
        approval: { ...over, id: "00000002" },
        created: true,
      });
    },
  );

  it.each(["approved", "rejected", "used"] as const)(
    "creates a new one when the previous one is %s",
    (status) => {
      const { approvals, request } = setup();
      const first = request();
      approvals.save({ ...first.approval, status });

      expect(request()).toMatchObject({
        approval: { id: "00000002", status: "pending" },
        created: true,
      });
    },
  );
});

describe("systemIds.approvalId", () => {
  it("is 8 hex characters", () => {
    expect(systemIds.approvalId()).toMatch(/^[0-9a-f]{8}$/);
  });
});
