import type { SweepPlan } from "../../domain/model/sweep-plan.ts";
import type { SweepReport } from "../../domain/model/sweep-report.ts";
import type { SweepReportRepository } from "./sweep-report.repository.ts";

export type SweepPlanRequest = {
  /** Bring missing objects from `origin`; false for a dry run. */
  fetch: boolean;
  /** Epoch ms; the clock of the grace periods. */
  now: () => number;
  /** Aborted: the plan is given up, with the signal's error. */
  signal?: AbortSignal;
  /** When a commit was last tried and got no PR, ISO, by `attemptKey`. */
  noPr?: ReadonlyMap<string, string>;
};

export type SweepApplyRequest = {
  now: () => number;
  /** Aborted: the item at hand is finished at most, and nothing further changes. */
  signal?: AbortSignal;
  /** Where each entry is written, as it happens. */
  report: Pick<SweepReportRepository, "open" | "append">;
};

/**
 * The git and gh steps of the worktree and branch sweep
 * (docs/plan/worktree-sweep/spec.md). They are one port on purpose: each change
 * is checked again against git right before it is made, rule and read by turns,
 * so the steps stay together and call the rules of the domain themselves.
 */
export interface WorktreeSweepGateway {
  /** What the sweep would do now. Changes nothing but, with `fetch`, adds objects. */
  plan(request: SweepPlanRequest): Promise<SweepPlan>;
  /** Does what the plan says, checking everything again first. */
  apply(plan: SweepPlan, request: SweepApplyRequest): Promise<SweepReport>;
}
