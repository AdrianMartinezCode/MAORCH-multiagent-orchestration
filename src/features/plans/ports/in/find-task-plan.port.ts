import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";
import type { FindTaskPlanQuery } from "../../queries/find-task-plan/find-task-plan.query.ts";

export interface FindTaskPlanPort
  extends UseCase<FindTaskPlanQuery, PlanView | null> {}
