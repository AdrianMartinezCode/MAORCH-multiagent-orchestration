// Marks one step of a run's plan with its status: `update_plan(step, status)`.

import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { InvalidPlanCallError } from "../../domain/errors/invalid-plan-call.error.ts";
import { PlanNotFoundError } from "../../domain/errors/plan-not-found.error.ts";
import { STEP_STATUSES } from "../../domain/model/plan.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";
import type { MarkPlanStepPort } from "../../ports/in/mark-plan-step.port.ts";
import type { ViewPlanPort } from "../../ports/in/view-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import { ViewPlanQuery } from "../../queries/view-plan/view-plan.query.ts";
import type { MarkPlanStepCommand } from "./mark-plan-step.command.ts";

export class MarkPlanStepUseCase implements MarkPlanStepPort {
  constructor(
    private readonly plans: Pick<PlanRepository, "get" | "mark">,
    private readonly viewPlan: ViewPlanPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({
    taskId,
    settings,
    by,
    step,
    status,
    note,
  }: MarkPlanStepCommand): PlanView {
    const plan = this.plans.get(taskId);
    if (!plan) throw new PlanNotFoundError(taskId);
    const steps = plan.revisions.at(-1)?.steps ?? [];
    const known = steps.find((s) => s.id === step);
    if (!known) {
      throw new InvalidPlanCallError(
        `'step' must be one of ${steps.map((s) => s.id).join(", ")}`,
      );
    }
    if (status === undefined) {
      throw new InvalidPlanCallError(
        `'status' must be one of ${STEP_STATUSES.join(", ")}`,
      );
    }
    const stored = this.unitOfWork.run(() => {
      const saved = this.plans.mark(taskId, known.id, status, by, note);
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(taskId, "plan.updated", {
          version: saved.version,
          approval: saved.approval,
          by,
          step: known.id,
          status,
        }),
      );
      return saved;
    });
    return this.viewPlan.execute(new ViewPlanQuery(stored, settings));
  }
}
