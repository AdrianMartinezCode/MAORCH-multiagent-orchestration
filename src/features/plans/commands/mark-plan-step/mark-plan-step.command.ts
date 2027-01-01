import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { StepStatus } from "../../domain/model/plan.ts";

export class MarkPlanStepCommand {
  constructor(
    readonly taskId: string,
    readonly settings: AdaptiveSettings,
    readonly by: string,
    /** Refused unless a step of the plan. */
    readonly step: string | undefined,
    /** Refused when none was given that is a step status. */
    readonly status: StepStatus | undefined,
    readonly note?: string,
  ) {}
}
