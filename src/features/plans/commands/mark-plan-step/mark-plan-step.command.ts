import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";

export class MarkPlanStepCommand {
  constructor(
    readonly taskId: string,
    readonly settings: AdaptiveSettings,
    readonly by: string,
    /** As called: refused unless a step of the plan. */
    readonly step: unknown,
    /** As called: refused unless a step status. */
    readonly status: unknown,
    readonly note?: string,
  ) {}
}
