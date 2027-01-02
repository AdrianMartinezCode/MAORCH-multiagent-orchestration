import { createHash } from "node:crypto";
import {
  namesTeam,
  TEAM_PREFIX,
} from "../../../../core/agent/domain/model/team-address.ts";
import type { TaskChange } from "../../../../core/task/domain/model/task-change.ts";
import type { CaseChanges } from "./case-changes.ts";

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

/** One change a `propose_change` call asks for. */
export type ProposedChange = {
  /** An agent id or `team:<id>`. */
  target: string;
  change: string;
  /** Finding ids it answers. */
  findings: string[];
  /** Run ids that show the problem; the first is the proposal's `before_run`. */
  evidenceRuns: string[];
  /** The target's owning lead; `prepare` fills it in. */
  lead?: string;
};

/** A checked batch: every proposal with its lead, and the payload hash a grant covers. */
export type PreparedBatch = {
  proposals: ProposedChange[];
  caseChanges?: CaseChanges;
  /** The sorted, distinct owning leads. */
  leads: string[];
  hash: string;
};

/** An agent or team and who leads it. */
export type TargetOwner = { target: string; lead: string };

/** What an allowed batch made: the proposals and the task changes to queue. */
export type ProposedTasks = {
  proposalIds: string[];
  ops: TaskChange[];
  landingTask?: string;
  /** The state of the task the commit already had. */
  landingState?: string;
};

/** Who owns a target nobody leads: the ops agent. */
export const FALLBACK_LEAD = "ops";

type TeamLike = { id: string; lead: string; members: readonly string[] };

/**
 * The lead who owns a change to `target`: the lead of the team the agent is in,
 * the lead of `team:<id>`, or `ops` for an agent in no team. Null for a team
 * that does not exist.
 */
export function owningLead(
  teams: readonly TeamLike[],
  target: string,
): string | null {
  if (namesTeam(target)) {
    const id = target.slice(TEAM_PREFIX.length);
    return teams.find((t) => t.id === id)?.lead ?? null;
  }
  return teams.find((t) => t.members.includes(target))?.lead ?? FALLBACK_LEAD;
}

/** What a prepared batch gets on top of its proposals and case changes. */
export function preparedFields(
  proposals: readonly ProposedChange[],
  caseChanges: CaseChanges | undefined,
): { leads: string[]; hash: string } {
  const leads = [...new Set(proposals.flatMap((p) => p.lead ?? []))].sort();
  const hash = createHash("sha256")
    .update(JSON.stringify({ proposals, caseChanges: caseChanges ?? null }))
    .digest("hex")
    .slice(0, 16);
  return { leads, hash };
}

/** Why a batch of case changes alone is not sent again: the human rejected its commit. */
export const rejectedCommitProblem = (commit: string): string =>
  `propose_change: the human rejected a batch holding commit ${commit}; do not send these cases again alone`;

/** Whether the stored arguments of a rejected request hold this commit. */
export function holdsCommit(
  args: Record<string, unknown>,
  commit: string,
): boolean {
  const { caseChanges } = args;
  return (
    typeof caseChanges === "object" &&
    caseChanges !== null &&
    !Array.isArray(caseChanges) &&
    "commit" in caseChanges &&
    caseChanges.commit === commit
  );
}

/** The record of a proposal the gate allowed. */
export const approvedProposal = (
  p: ProposedChange,
  ids: { id: string; taskId: string },
  now: string,
): Proposal => ({
  id: ids.id,
  target: p.target,
  findings: p.findings,
  change: p.change,
  evidence: p.evidenceRuns,
  status: "approved",
  taskId: ids.taskId,
  beforeRun: p.evidenceRuns[0] ?? null,
  afterRun: null,
  outcome: null,
  createdAt: now,
  updatedAt: now,
});

/** The task a proposal's owning lead gets. */
export const leadTaskInput = (id: string, p: ProposedChange): string =>
  [
    `The evals team proposes a change to ${p.target} (proposal ${id}), approved by the human:`,
    "",
    p.change,
    "",
    `Findings: ${p.findings.join(", ")}`,
    `Evidence runs: ${p.evidenceRuns.join(", ")}`,
  ].join("\n");

/** What a re-run decided about a proposal. */
export type ProposalOutcome = {
  readonly status: "confirmed" | "refuted";
  readonly afterRun: string;
  readonly outcome: string;
  readonly updatedAt: string;
};
