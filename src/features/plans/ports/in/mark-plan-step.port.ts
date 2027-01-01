import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { MarkPlanStepCommand } from "../../commands/mark-plan-step/mark-plan-step.command.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";

export interface MarkPlanStepPort
  extends UseCase<MarkPlanStepCommand, PlanView> {}
