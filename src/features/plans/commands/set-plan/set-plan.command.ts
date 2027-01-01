import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";

export class SetPlanCommand {
  constructor(
    readonly taskId: string,
    /** The workflow's name, and its settings. */
    readonly workflow: string,
    readonly settings: AdaptiveSettings,
    readonly by: string,
    /** The draft as the tool was called with it. */
    readonly args: Record<string, unknown>,
  ) {}
}
