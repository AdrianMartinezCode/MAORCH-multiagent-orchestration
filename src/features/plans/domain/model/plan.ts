// Stored plans of adaptive workflow runs (ADR 0120): one plan per run task,
// every revision kept with its reason, the approval state, and the explicit
// status of each step. Checking a plan is not done here
// (plan-check.ts beside this file, ADR 0136).

export const STEP_STATUSES = [
  "pending",
  "running",
  "done",
  "failed",
  "skipped",
] as const;

export type StepStatus = (typeof STEP_STATUSES)[number];

export type PlanApproval = "pending" | "approved" | "rejected" | "not-required";

export type PlanStep = {
  /** Unique in the plan: `scout`, `build-api`. */
  readonly id: string;
  /** A step template (a file with `when:`) of the workflow's library. */
  readonly template: string;
  readonly title: string;
  /** Who does it; the template's agent when absent, the lead when neither has one. */
  readonly agent?: string;
  readonly dependsOn: readonly string[];
  readonly gate?: "human";
  readonly acceptance: readonly string[];
};

export type PlanRevision = {
  readonly version: number;
  readonly size: string;
  readonly rationale: string;
  readonly risks: readonly string[];
  readonly steps: readonly PlanStep[];
  /** Why this version replaced the last; absent on version 1. */
  readonly reason?: string;
  readonly by: string;
  readonly createdAt: string;
};

export type StepMark = {
  readonly status: StepStatus;
  readonly note?: string;
  readonly by: string;
  readonly at: string;
};

export type StoredPlan = {
  readonly taskId: string;
  readonly workflow: string;
  /** The newest revision's version. */
  readonly version: number;
  readonly approval: PlanApproval;
  /** The version the approval holds for. */
  readonly approvedVersion?: number;
  readonly approvalBy?: string;
  readonly approvalNote?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Oldest first; the last is the current plan. */
  readonly revisions: readonly PlanRevision[];
  /** Explicit step statuses by step id, kept across revisions. */
  readonly marks: Readonly<Record<string, StepMark>>;
};

export type NewRevision = Omit<PlanRevision, "version" | "createdAt">;

export type ApprovalChange = {
  readonly approval: PlanApproval;
  readonly by?: string;
  readonly note?: string;
  /** For `approved`: the version it holds for; the newest by default. */
  readonly version?: number;
};

/** The version an approval state holds for, when the plan is at `version`. */
function approvedVersionOf(
  { approval, version: named }: ApprovalChange,
  version: number,
): number | undefined {
  if (approval === "approved") return named ?? version;
  return approval === "not-required" ? version : undefined;
}

/** `plan` after an answer on it: the earlier answer is replaced whole. */
export function withApproval(
  plan: StoredPlan,
  change: ApprovalChange,
  at: string,
): StoredPlan {
  const {
    approvedVersion: _v,
    approvalBy: _b,
    approvalNote: _n,
    ...rest
  } = plan;
  const { approval, by, note } = change;
  const approvedVersion = approvedVersionOf(change, plan.version);
  return {
    ...rest,
    approval,
    ...(approvedVersion !== undefined && { approvedVersion }),
    ...(by !== undefined && { approvalBy: by }),
    ...(note !== undefined && { approvalNote: note }),
    updatedAt: at,
  };
}

/**
 * `previous` with `revision` as its next version, in the approval state given;
 * version 1 when there is no `previous`. The marks stay.
 */
export function revisePlan(
  previous: StoredPlan | null,
  {
    taskId,
    workflow,
    revision,
    approval: change,
    at,
  }: {
    readonly taskId: string;
    readonly workflow: string;
    readonly revision: NewRevision;
    readonly approval: ApprovalChange;
    readonly at: string;
  },
): StoredPlan {
  const version = (previous?.version ?? 0) + 1;
  const { approval, by, note } = change;
  const approvedVersion = approvedVersionOf(change, version);
  return {
    taskId,
    workflow: previous?.workflow ?? workflow,
    version,
    approval,
    ...(approvedVersion !== undefined && { approvedVersion }),
    ...(by !== undefined && { approvalBy: by }),
    ...(note !== undefined && { approvalNote: note }),
    createdAt: previous?.createdAt ?? at,
    updatedAt: at,
    revisions: [
      ...(previous?.revisions ?? []),
      { ...revision, version, createdAt: at },
    ],
    marks: previous?.marks ?? {},
  };
}
