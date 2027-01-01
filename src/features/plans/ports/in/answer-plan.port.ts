import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { AnswerPlanCommand } from "../../commands/answer-plan/answer-plan.command.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";

export interface AnswerPlanPort extends UseCase<AnswerPlanCommand, PlanView> {}
