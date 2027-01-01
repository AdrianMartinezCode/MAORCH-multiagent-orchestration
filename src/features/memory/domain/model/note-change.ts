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
  id: string;
  agent: string;
  scope: "role" | "project";
  /** The project folder key; null for role notes. */
  projectKey: string | null;
  topic: string;
  noteId: string;
  op: ChangeOp;
  oldText: string;
  /** Null for a delete. */
  newText: string | null;
  proposedBy: string;
  proposedAt: string;
  status: ChangeStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
};

export type NewMemoryChange = Pick<
  MemoryChange,
  | "agent"
  | "scope"
  | "projectKey"
  | "topic"
  | "noteId"
  | "op"
  | "oldText"
  | "newText"
  | "proposedBy"
>;
