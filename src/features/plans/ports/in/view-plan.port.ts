import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";
import type { ViewPlanQuery } from "../../queries/view-plan/view-plan.query.ts";

/** A stored plan as it is shown, with the progress of its run's tasks. */
export interface ViewPlanPort extends UseCase<ViewPlanQuery, PlanView> {}
