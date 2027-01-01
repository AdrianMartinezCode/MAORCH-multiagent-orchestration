// The plan of a task, for `GET /api/tasks/:id/plan` and `pnpm cli plan`.

import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import {
  type AdaptiveSettings,
  readAdaptive,
} from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import { type PlanView, planView } from "../../domain/model/plan-progress.ts";
import type { FindTaskPlanPort } from "../../ports/in/find-task-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import type { PlanWorkflowReader } from "../../ports/out/plan-workflow.reader.ts";
import type { FindTaskPlanQuery } from "./find-task-plan.query.ts";

export class FindTaskPlanUseCase implements FindTaskPlanPort {
  constructor(
    private readonly plans: Pick<PlanRepository, "get">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly workflows: Pick<PlanWorkflowReader, "find">,
  ) {}

  execute({ taskId }: FindTaskPlanQuery): PlanView | null {
    const plan = this.plans.get(taskId);
    if (!plan) return null;
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    const children = this.listSubtasks.execute(new ListSubtasksQuery(taskId));
    return planView(plan, this.settingsOf(plan.workflow), { task, children });
  }

  /** None when the folder does not load: agents then show as written. */
  private settingsOf(name: string): AdaptiveSettings | undefined {
    const workflow = this.workflows.find(name);
    if (!workflow) return undefined;
    try {
      return readAdaptive(workflow);
    } catch (e) {
      if (e instanceof AgentConfigError) return undefined;
      throw e;
    }
  }
}
