import {
  type ApprovalChange,
  type NewRevision,
  revisePlan,
} from "../../src/features/plans/domain/model/plan.ts";
import type { PlanRepository } from "../../src/features/plans/ports/out/plan.repository.ts";

/** Stores the next version of the plan of `taskId`, as `set_plan` would. */
export function addRevision(
  plans: Pick<PlanRepository, "get" | "addRevision">,
  taskId: string,
  workflow: string,
  revision: NewRevision,
  approval: ApprovalChange,
) {
  return plans.addRevision(
    revisePlan(plans.get(taskId), {
      taskId,
      workflow,
      revision,
      approval,
      at: new Date().toISOString(),
    }),
  );
}
