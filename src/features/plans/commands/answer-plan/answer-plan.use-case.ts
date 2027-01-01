// Records the caller's answer on a plan: `update_plan(approval)`.

import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { PlanConflictError } from "../../domain/errors/plan-conflict.error.ts";
import { PlanNotFoundError } from "../../domain/errors/plan-not-found.error.ts";
import { type PlanView, planView } from "../../domain/model/plan-progress.ts";
import type { AnswerPlanPort } from "../../ports/in/answer-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import type { AnswerPlanCommand } from "./answer-plan.command.ts";

export class AnswerPlanUseCase implements AnswerPlanPort {
  constructor(
    private readonly plans: PlanRepository,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
  ) {}

  execute({
    taskId,
    settings,
    by,
    approval,
    note,
  }: AnswerPlanCommand): PlanView {
    const plan = this.plans.get(taskId);
    if (!plan) throw new PlanNotFoundError(taskId);
    if (plan.approval === "not-required") {
      throw new PlanConflictError(`plan v${plan.version} needs no approval`);
    }
    const stored = this.plans.setApproval(taskId, {
      approval,
      by,
      ...(note !== undefined && { note }),
      version: plan.version,
    });
    this.recordTaskEvent.execute(
      new RecordTaskEventCommand(taskId, "plan.updated", {
        version: stored.version,
        approval: stored.approval,
        by,
      }),
    );
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    const children = this.listSubtasks.execute(new ListSubtasksQuery(taskId));
    return planView(stored, settings, { task, children });
  }
}
