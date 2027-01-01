// Approvals (ADR 0037): an `ask` decision becomes a pending request; the
// human approves (a one-shot grant) or rejects it.

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Caller } from "../../../shared/caller.ts";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "used";

export type Approval = {
  /** Short id the human types: `pnpm cli approve <id>`. */
  readonly id: string;
  readonly agent: AgentId;
  readonly thread: string;
  /** The message whose turn asked. */
  readonly messageId: string;
  /** As in the audit table: `send_message`, `tool:Bash`, ... */
  readonly action: string;
  readonly args: Record<string, unknown>;
  /** Matches a retry of the same action (ADR 0037). */
  readonly key: string;
  /** The rule that asked. */
  readonly rule: string;
  readonly status: ApprovalStatus;
  readonly reason?: string;
  readonly createdAt: string;
  readonly decidedAt?: string;
  /** `human`, `external:<name>`, or `cancel` when dismissed (ADR 0093). */
  readonly decidedBy?: Caller | "cancel";
};

export type NewApproval = Pick<
  Approval,
  "agent" | "thread" | "messageId" | "action" | "args" | "key" | "rule"
>;

/** Who decided a pending approval, and why. */
export type ApprovalDecision = {
  readonly by: Caller;
  readonly reason?: string | undefined;
};

/** The audit-style name and args of a gated action (`tool:Bash`, `send_message`). */
export type Audited = {
  readonly action: string;
  readonly args: Record<string, unknown>;
};

/** As SQLite's `LIKE`, which ignores the case of ASCII letters only. */
const DISMISSED_GRANT = /^dismissed after approval: /i;

export const Approval = {
  /** Makes every new approval: it starts pending. */
  create(fields: NewApproval & { id: string }, at: string): Approval {
    return { ...fields, status: "pending", createdAt: at };
  },
  /** "Bash `git status`", "send_message to writer". */
  summarize({ action, args }: Audited): string {
    if (action === "send_message") return `send_message to ${String(args.to)}`;
    const name = action.replace(/^tool:/, "");
    const subject = [
      "command",
      "file_path",
      "notebook_path",
      "url",
      "query",
    ].find((k) => typeof args[k] === "string");
    return subject ? `${name} \`${String(args[subject])}\`` : name;
  },
  /** pending → approved or rejected, or null when it is not pending. */
  decide(
    approval: Approval,
    approve: boolean,
    { by, reason }: ApprovalDecision,
    at: string,
  ): Approval | null {
    if (approval.status !== "pending") return null;
    return {
      ...approval,
      status: approve ? "approved" : "rejected",
      ...(reason !== undefined && { reason }),
      decidedAt: at,
      decidedBy: by,
    };
  },
  /**
   * Pending, or approved and unused → rejected; null for any other. An approved
   * one keeps who decided it and when.
   */
  dismiss(approval: Approval, why: string, at: string): Approval | null {
    if (approval.status === "pending") {
      return {
        ...approval,
        status: "rejected",
        reason: `dismissed: ${why}`,
        decidedAt: at,
        decidedBy: "cancel",
      };
    }
    if (approval.status !== "approved") return null;
    return {
      ...approval,
      status: "rejected",
      reason: `dismissed after approval: ${why}`,
    };
  },
  /** approved → used, or null when there is no grant to use. */
  use(approval: Approval): Approval | null {
    if (approval.status !== "approved") return null;
    return { ...approval, status: "used" };
  },
  /**
   * A person rejected it; a dismissal is no rejection (ADR 0093). The SQLite
   * `rejectedByPerson` query says the same, held equal by the contract test.
   */
  rejectedByPerson(approval: Approval): boolean {
    return (
      approval.status === "rejected" &&
      approval.decidedBy !== "cancel" &&
      !DISMISSED_GRANT.test(approval.reason ?? "")
    );
  },
};
