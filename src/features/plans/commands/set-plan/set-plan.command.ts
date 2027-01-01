import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { PlanDraft } from "../../domain/model/plan-draft.ts";

export class SetPlanCommand {
  constructor(
    readonly taskId: string,
    /** The workflow's name, and its settings. */
    readonly workflow: string,
    readonly settings: AdaptiveSettings,
    readonly by: string,
    readonly draft: PlanDraft,
  ) {}
}
