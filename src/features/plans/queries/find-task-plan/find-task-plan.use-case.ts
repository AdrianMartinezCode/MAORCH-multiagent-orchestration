// The plan of a task, for `GET /api/tasks/:id/plan` and `pnpm cli plan`.

import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import {
  type AdaptiveSettings,
  readAdaptive,
} from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { PlanView } from "../../domain/model/plan-progress.ts";
import type { FindTaskPlanPort } from "../../ports/in/find-task-plan.port.ts";
import type { ViewPlanPort } from "../../ports/in/view-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import type { PlanWorkflowReader } from "../../ports/out/plan-workflow.reader.ts";
import { ViewPlanQuery } from "../view-plan/view-plan.query.ts";
import type { FindTaskPlanQuery } from "./find-task-plan.query.ts";

export class FindTaskPlanUseCase implements FindTaskPlanPort {
  constructor(
    private readonly plans: Pick<PlanRepository, "get">,
    private readonly viewPlan: ViewPlanPort,
    private readonly workflows: Pick<PlanWorkflowReader, "find">,
  ) {}

  execute({ taskId }: FindTaskPlanQuery): PlanView | null {
    const plan = this.plans.get(taskId);
    if (!plan) return null;
    const settings = this.settingsOf(plan.workflow);
    return this.viewPlan.execute(new ViewPlanQuery(plan, settings));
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
