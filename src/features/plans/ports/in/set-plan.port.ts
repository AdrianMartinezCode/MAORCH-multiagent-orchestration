import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { SetPlanCommand } from "../../commands/set-plan/set-plan.command.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";

export type SetPlanResult = { outcome: "stored" | "unchanged"; view: PlanView };

export interface SetPlanPort extends UseCase<SetPlanCommand, SetPlanResult> {}
