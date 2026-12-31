// Approvals (ADR 0037): storing and finding them. The rules are the entity's.

import type { Caller } from "../../../domain/caller.ts";
import type { AgentId } from "../../../domain/types.ts";
import type { Approval, NewApproval } from "../../domain/model/approval.ts";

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

  // The four below decide as well as store. They go when the callers and the
  // test seeds are switched to the use cases (E3).

  /** The thread's pending request for the same agent and key, or a new one (ADR 0191). */
  request(req: NewApproval): { approval: Approval; created: boolean };
  /** pending → approved or rejected. Throws when not pending. */
  decide(id: string, approve: boolean, reason?: string, by?: Caller): Approval;
  /** The thread's pending and unused approvals → rejected; returns them. */
  dismissThread(thread: string, why: string): Approval[];
  /** approved → used. False when the grant was already used. */
  use(id: string): boolean;
}
