// Approvals (ADR 0037): storing and finding them. The rules are the entity's.

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Approval } from "../../domain/model/approval.ts";

export interface ApprovalRepository {
  /** Throws when the id is taken. */
  add(approval: Approval): void;
  /** Stores the approval as given; an unknown id stores nothing. */
  save(approval: Approval): void;
  get(id: string): Approval | null;
  /** Oldest first, as `open` and `openOfThread`. */
  pending(): Approval[];
  /** Pending, or approved and not used yet. */
  open(): Approval[];
  /** The thread's `open` ones. */
  openOfThread(thread: string): Approval[];
  /** The requests a person rejected: `Approval.rejectedByPerson`. */
  rejectedByPerson(): Approval[];
  /** The thread's pending request for the agent and key. */
  pendingFor(agent: AgentId, thread: string, key: string): Approval | null;
  /** An approved, unused grant for the agent and key. */
  grantFor(agent: AgentId, key: string): Approval | null;
}
