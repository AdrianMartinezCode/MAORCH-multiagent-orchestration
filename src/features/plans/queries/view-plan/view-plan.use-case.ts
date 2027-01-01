import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { type PlanView, planView } from "../../domain/model/plan-progress.ts";
import type { ViewPlanPort } from "../../ports/in/view-plan.port.ts";
import type { ViewPlanQuery } from "./view-plan.query.ts";

export class ViewPlanUseCase implements ViewPlanPort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
  ) {}

  execute({ plan, settings }: ViewPlanQuery): PlanView {
    const [task] = this.findTaskChain.execute(
      new FindTaskChainQuery(plan.taskId),
    );
    const children = this.listSubtasks.execute(
      new ListSubtasksQuery(plan.taskId),
    );
    return planView(plan, settings, { task, children });
  }
}
