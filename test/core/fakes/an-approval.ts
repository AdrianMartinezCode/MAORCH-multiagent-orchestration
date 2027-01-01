import type { Approval } from "../../../src/core/approval/domain/model/approval.ts";

export function anApproval(over: Partial<Approval> = {}): Approval {
  return {
    id: "a1",
    agent: "worker",
    thread: "chat",
    messageId: "m1",
    action: "send_message",
    args: {},
    key: "k",
    rule: "r",
    status: "pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}
