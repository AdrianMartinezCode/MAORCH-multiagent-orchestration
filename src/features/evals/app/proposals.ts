// `propose_change` (ADR 0162 §6, E4): one batched call that asks the human
// once for every proposal and case change of a review; case changes alone are
// allowed without asking (ADR 0200), except in a tainted thread. The call is
// parsed, its owning leads and payload hash are worked out before the gate, and
// only after its allow does `executeProposals` record the rows and make the
// tasks.
import type { Caller } from "../../../core/shared/caller.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../core/shared/id.generator.ts";
import type { TaskChange } from "../../../core/task/domain/model/task-change.ts";
import {
  type BranchRead,
  type CaseChanges,
  caseNamesProblem,
  pinCaseChanges,
} from "../domain/model/case-changes.ts";
import {
  LANDING_BUDGET_USD,
  landingInput,
  landingTaskId,
} from "../domain/model/landing-task.ts";
import {
  approvedProposal,
  FALLBACK_LEAD,
  holdsCommit,
  leadTaskInput,
  owningLead,
  type ProposedChange,
  preparedFields,
  rejectedCommitProblem,
  TEAM_PREFIX,
} from "../domain/model/proposal.ts";
import type { ProposalRepository } from "../ports/out/proposal.repository.ts";

export {
  type CaseChanges,
  FALLBACK_LEAD,
  LANDING_BUDGET_USD,
  landingInput,
  owningLead,
  type ProposedChange,
};

/** What `prepare` reads of the case changes' branch. */
type CaseBranch = {
  /** The branch's head and each path it changed since origin/main, with git's modes. */
  branchChanges: (branch: string) => BranchRead;
  /** Why the file does not parse as it stands in `commit`, or null. */
  contentError: (commit: string, path: string) => string | null;
};

export type ProposeChange = {
  kind: "propose_change";
  proposals: ProposedChange[];
  caseChanges?: CaseChanges;
  /** The sorted, distinct owning leads; `prepare` fills it in. */
  leads?: string[];
  /** A hash of the payload, so a grant covers exactly this batch. */
  hash?: string;
};

type TeamLike = { id: string; lead: string; members: readonly string[] };

const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";
const list = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every(text);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The case changes of a call, their names checked as sent: nothing is trimmed. */
function parseCaseChanges(
  value: unknown,
): { caseChanges: CaseChanges } | { error: string } {
  if (!isObject(value) || !text(value.branch) || !list(value.files)) {
    return {
      error:
        "propose_change: 'case_changes' needs a non-empty 'branch' and a non-empty list 'files'",
    };
  }
  const { branch, files } = value;
  const problem = caseNamesProblem(branch, files);
  if (problem !== null) return { error: problem };
  return { caseChanges: { branch, files } };
}

/**
 * Parses the tool call; every proposal needs a target, a change, findings and
 * evidence runs. A batch may hold only case changes (ADR 0168 §4): there is no
 * behaviour proposal to back with a run.
 */
export function parseProposeChange(
  args: Record<string, unknown>,
): { action: ProposeChange } | { error: string } {
  const { case_changes } = args;
  const proposals = args.proposals ?? [];
  if (!Array.isArray(proposals)) {
    return { error: "propose_change: 'proposals' must be a list" };
  }
  const hasCases = case_changes !== undefined && case_changes !== null;
  if (proposals.length === 0 && !hasCases) {
    return {
      error:
        "propose_change needs a non-empty list 'proposals' or 'case_changes'",
    };
  }
  const parsed: ProposedChange[] = [];
  for (const [i, p] of proposals.entries()) {
    const at = `proposals[${i}]`;
    if (!isObject(p))
      return { error: `propose_change: ${at} must be an object` };
    if (!text(p.target) || !text(p.change)) {
      return {
        error: `propose_change: ${at} needs a non-empty 'target' and 'change'`,
      };
    }
    if (!list(p.findings)) {
      return {
        error: `propose_change: ${at} needs a non-empty list 'findings' of finding ids`,
      };
    }
    if (!list(p.evidence_runs)) {
      return {
        error: `propose_change: ${at} needs a non-empty list 'evidence_runs' of run ids`,
      };
    }
    parsed.push({
      target: p.target.trim(),
      change: p.change.trim(),
      findings: p.findings.map((f) => f.trim()),
      evidenceRuns: p.evidence_runs.map((r) => r.trim()),
    });
  }
  let caseChanges: CaseChanges | undefined;
  if (hasCases) {
    const made = parseCaseChanges(case_changes);
    if ("error" in made) return made;
    caseChanges = made.caseChanges;
  }
  return {
    action: {
      kind: "propose_change",
      proposals: parsed,
      ...(caseChanges && { caseChanges }),
    },
  };
}

/**
 * Checks each target, evidence run and the case changes' branch, and adds what
 * the gate needs: every proposal's owning lead, the sorted distinct leads, the
 * branch's commit and a hash of the payload. Case changes alone are refused for
 * a commit the human already rejected: the gate would let them land unasked.
 */
export function prepareProposeChange(
  action: ProposeChange,
  known: {
    teams: readonly TeamLike[];
    hasAgent: (id: string) => boolean;
    runExists: (id: string) => boolean;
    /** The stored arguments of each request the human rejected: the prepared action. */
    rejected: () => readonly Record<string, unknown>[];
  } & CaseBranch,
): { action: ProposeChange } | { error: string } {
  const proposals: ProposedChange[] = [];
  for (const p of action.proposals) {
    const lead = owningLead(known.teams, p.target);
    const exists = p.target.startsWith(TEAM_PREFIX)
      ? lead !== null
      : known.hasAgent(p.target);
    if (!exists || lead === null) {
      return { error: `no agent or team '${p.target}'` };
    }
    const missing = p.evidenceRuns.find((r) => !known.runExists(r));
    if (missing !== undefined) return { error: `no run ${missing}` };
    proposals.push({ ...p, lead });
  }
  let caseChanges: CaseChanges | undefined;
  if (action.caseChanges) {
    const pinned = pinCaseChanges(
      action.caseChanges,
      known.branchChanges(action.caseChanges.branch),
      known.contentError,
    );
    if ("error" in pinned) return pinned;
    caseChanges = pinned.caseChanges;
    const { commit } = pinned.caseChanges;
    if (
      proposals.length === 0 &&
      known.rejected().some((a) => holdsCommit(a, commit))
    ) {
      return { error: rejectedCommitProblem(commit) };
    }
  }
  return {
    action: {
      ...action,
      proposals,
      ...(caseChanges && { caseChanges }),
      ...preparedFields(proposals, caseChanges),
    },
  };
}

/** The action as the Prolog list the rules match on: the leads and the payload hash. */
export const proposeTerm = (action: ProposeChange): string[] => [
  "propose_change",
  JSON.stringify(action.leads ?? []),
  action.hash ?? "",
];

/**
 * After the gate's allow: records each proposal as `approved` and makes the task
 * for its owning lead, and one task for ops that lands the case changes, unless
 * the commit already has one (`landingState` then says what became of it).
 * Returns the task ops for the turn to queue; nothing is written when a proposal
 * has no lead, that is, was never prepared.
 */
export function executeProposals(
  deps: {
    evalProposals: Pick<ProposalRepository, "add">;
    ids: Pick<IdGenerator, "uuid" | "taskId">;
    clock: Pick<Clock, "now">;
    /** A task's state, or undefined when there is none. */
    taskState: (id: string) => string | undefined;
  },
  action: ProposeChange,
  base: {
    requestedBy: Caller;
    parentTaskId?: string;
    replyThread?: string;
    cause?: string;
  },
  /** The budget cap of a new task for this agent, as `executeTask` works it out. */
  budgetFor: (agent: string) => number | undefined = () => undefined,
  /** Whether a grant of the human allowed this call. */
  approved = false,
): {
  proposalIds: string[];
  ops: TaskChange[];
  landingTask?: string;
  landingState?: string;
} {
  if (
    action.hash === undefined ||
    action.proposals.some((p) => p.lead === undefined)
  ) {
    throw new Error(
      "propose_change was not prepared: no hash or a proposal has no lead",
    );
  }
  const now = new Date(deps.clock.now()).toISOString();
  const proposalIds: string[] = [];
  const ops: TaskChange[] = [];
  for (const p of action.proposals) {
    const lead = p.lead as string;
    const id = deps.ids.uuid();
    const taskId = deps.ids.taskId();
    deps.evalProposals.add(approvedProposal(p, { id, taskId }, now));
    const budgetUsd = budgetFor(lead);
    ops.push({
      op: "create",
      id: taskId,
      agent: lead,
      input: leadTaskInput(id, p),
      ...base,
      ...(budgetUsd !== undefined && { budgetUsd }),
    });
    proposalIds.push(id);
  }
  if (!action.caseChanges) return { proposalIds, ops };
  // `human`: ops takes tasks from the human and outside sessions only. No
  // parent, reply thread or cause, so no agent hears of it.
  const landingTask = landingTaskId(action.caseChanges.commit as string);
  const landingState = deps.taskState(landingTask);
  if (landingState !== undefined) {
    return { proposalIds, ops, landingTask, landingState };
  }
  ops.push({
    op: "create",
    id: landingTask,
    agent: FALLBACK_LEAD,
    input: landingInput(action.caseChanges, approved),
    requestedBy: "human",
    budgetUsd: LANDING_BUDGET_USD,
  });
  return { proposalIds, ops, landingTask };
}
