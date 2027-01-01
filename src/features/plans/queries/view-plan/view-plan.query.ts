import type { AdaptiveSettings } from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { StoredPlan } from "../../domain/model/plan.ts";

export class ViewPlanQuery {
  constructor(
    readonly plan: StoredPlan,
    /** None when the workflow does not load: agents then show as written. */
    readonly settings: AdaptiveSettings | undefined,
  ) {}
}
