import type {
  ApprovalChange,
  StepStatus,
  StoredPlan,
} from "../../domain/model/plan.ts";

export interface PlanRepository {
  get(taskId: string): StoredPlan | null;
  /** Plans of runs of `workflow`, newest first. */
  byWorkflow(workflow: string): StoredPlan[];
  /** Stores the newest revision of `plan` and its state (version 1 creates the plan). */
  addRevision(plan: StoredPlan): StoredPlan;
  setApproval(taskId: string, change: ApprovalChange): StoredPlan;
  mark(
    taskId: string,
    stepId: string,
    status: StepStatus,
    by: string,
    note?: string,
  ): StoredPlan;
}

/** What code that reads or writes plans takes: the plan repository, under the name callers use. */
export type PlanRepos = { readonly plans: PlanRepository };

// The feature adds its repository to the store port; core never names it.
declare module "../../../../ports/store/store.ts" {
  interface FeatureRepositories extends PlanRepos {}
}
