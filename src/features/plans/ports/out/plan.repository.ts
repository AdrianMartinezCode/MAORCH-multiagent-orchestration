import type { StoredPlan } from "../../domain/model/plan.ts";

/** The stored plans of old runs: read, never written. */
export interface PlanRepository {
  get(taskId: string): StoredPlan | null;
}

// The feature adds its repository to the store port; core never names it.
declare module "../../../types.ts" {
  interface FeatureRepositories {
    readonly plans: PlanRepository;
  }
}
