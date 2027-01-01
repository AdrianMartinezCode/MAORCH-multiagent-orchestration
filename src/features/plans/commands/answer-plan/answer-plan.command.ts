import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";

export class AnswerPlanCommand {
  constructor(
    readonly taskId: string,
    readonly settings: AdaptiveSettings,
    readonly by: string,
    readonly approval: "approved" | "rejected",
    readonly note?: string,
  ) {}
}
