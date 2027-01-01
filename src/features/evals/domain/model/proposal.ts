export type ProposalStatus =
  | "proposed"
  | "approved"
  | "rejected"
  | "landed"
  | "confirmed"
  | "refuted";

/** One change proposed for an agent or team (`eval_proposals`, ADR 0162 §6). */
export type Proposal = {
  readonly id: string;
  readonly target: string;
  /** Finding ids it answers. */
  readonly findings: string[];
  readonly change: string;
  /** Run ids that show the problem. */
  readonly evidence: string[];
  readonly status: ProposalStatus;
  /** The task that carries the change out. */
  readonly taskId: string | null;
  readonly beforeRun: string | null;
  readonly afterRun: string | null;
  readonly outcome: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** What a re-run decided about a proposal. */
export type ProposalOutcome = {
  readonly status: "confirmed" | "refuted";
  readonly afterRun: string;
  readonly outcome: string;
  readonly updatedAt: string;
};
