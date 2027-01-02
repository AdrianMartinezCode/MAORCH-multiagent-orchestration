// Stored plans of adaptive workflow runs (ADR 0120): one plan per run task,
// every revision kept with its reason, the approval state, and the explicit
// status of each step. They are kept to be read: no code writes one any more.

export type StepStatus = "pending" | "running" | "done" | "failed" | "skipped";

export type PlanApproval = "pending" | "approved" | "rejected" | "not-required";

export type PlanStep = {
  /** Unique in the plan: `scout`, `build-api`. */
  readonly id: string;
  /** What kind of step it was, by the name its workflow gave it: `spec`, `build`. */
  readonly template: string;
  readonly title: string;
  /** Who does it; absent when the plan left it to the template or to the lead. */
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
