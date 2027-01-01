// A change an outside session proposed to an agent's notes (ADR 0169).

export type ChangeOp = "edit" | "delete";

export type ChangeStatus =
  | "pending"
  | "applied"
  | "rejected"
  | "replaced"
  | "stale";

/** One proposed edit or delete of one note: the exact note and texts, nothing a retry could widen. */
export type MemoryChange = {
  readonly id: string;
  readonly agent: string;
  readonly scope: "role" | "project";
  /** The project folder key; null for role notes. */
  readonly projectKey: string | null;
  readonly topic: string;
  readonly noteId: string;
  readonly op: ChangeOp;
  readonly oldText: string;
  /** Null for a delete. */
  readonly newText: string | null;
  readonly proposedBy: string;
  readonly proposedAt: string;
  readonly status: ChangeStatus;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly reason: string | null;
};

export type NewMemoryChange = Pick<
  MemoryChange,
  | "id"
  | "agent"
  | "scope"
  | "projectKey"
  | "topic"
  | "noteId"
  | "op"
  | "oldText"
  | "newText"
  | "proposedBy"
  | "proposedAt"
>;
