import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";
import type { GetPlanQuery } from "../../queries/get-plan/get-plan.query.ts";

export type AgentPlan = {
  taskId: string;
  /** The loaded workflow's name. */
  workflow: string;
  settings: AdaptiveSettings;
  /** Null while the run has no plan. */
  view: PlanView | null;
};

export interface GetPlanPort extends UseCase<GetPlanQuery, AgentPlan> {}
