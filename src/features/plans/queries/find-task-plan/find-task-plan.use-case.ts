// The plan of a task, for `GET /api/tasks/:id/plan` and `pnpm cli plan`.

import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { type PlanView, planView } from "../../domain/model/plan-progress.ts";
import type { FindTaskPlanPort } from "../../ports/in/find-task-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import type { FindTaskPlanQuery } from "./find-task-plan.query.ts";

export class FindTaskPlanUseCase implements FindTaskPlanPort {
  constructor(
    private readonly plans: PlanRepository,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
  ) {}

  execute({ taskId }: FindTaskPlanQuery): PlanView | null {
    const plan = this.plans.get(taskId);
    if (!plan) return null;
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    const children = this.listSubtasks.execute(new ListSubtasksQuery(taskId));
    return planView(plan, { task, children });
  }
}
