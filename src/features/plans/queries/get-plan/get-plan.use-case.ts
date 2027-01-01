// The plan of the run an agent's tool call means, which every plan tool asks
// first.

import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { UnreadableWorkflowError } from "../../../../core/workflow/domain/errors/unreadable-workflow.error.ts";
import { readAdaptive } from "../../../../core/workflow/domain/model/adaptive-settings.ts";
import { InvalidPlanCallError } from "../../domain/errors/invalid-plan-call.error.ts";
import { PlanConflictError } from "../../domain/errors/plan-conflict.error.ts";
import { planView } from "../../domain/model/plan-progress.ts";
import { runTask } from "../../domain/model/plan-run.ts";
import type { AgentPlan, GetPlanPort } from "../../ports/in/get-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import type { PlanWorkflowReader } from "../../ports/out/plan-workflow.reader.ts";
import type { GetPlanQuery } from "./get-plan.query.ts";

/** A workflow folder that does not read is a refusal with the same words. */
function readable<T>(read: () => T): T {
  try {
    return read();
  } catch (err) {
    if (err instanceof AgentConfigError) {
      throw new UnreadableWorkflowError(err.message);
    }
    throw err;
  }
}

export class GetPlanUseCase implements GetPlanPort {
  constructor(
    private readonly plans: Pick<PlanRepository, "get">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly workflows: Pick<PlanWorkflowReader, "load">,
  ) {}

  execute({ dir, thread, agent, taskId }: GetPlanQuery): AgentPlan {
    const workflow = readable(() => this.workflows.load(dir));
    if (workflow.kind !== "adaptive") {
      throw new InvalidPlanCallError(
        `workflow ${workflow.name} is ${workflow.kind}, not adaptive`,
      );
    }
    const settings = readable(() => readAdaptive(workflow));
    const own = Task.idOf(thread);
    if (!own) {
      throw new InvalidPlanCallError(
        "the plan tools work only from a task's thread",
      );
    }
    const run = runTask(this.chain(own), {
      own,
      agent,
      planner: settings.planner,
      taskId,
    });
    const plan = this.plans.get(run);
    const found = { taskId: run, workflow: workflow.name, settings };
    if (!plan) return { ...found, view: null };
    if (plan.workflow !== workflow.name) {
      throw new PlanConflictError(
        `task ${run} has a plan of workflow ${plan.workflow}`,
      );
    }
    const view = planView(plan, settings, {
      task: this.chain(run)[0],
      children: this.listSubtasks.execute(new ListSubtasksQuery(run)),
    });
    return { ...found, view };
  }

  private chain(taskId: string) {
    return this.findTaskChain.execute(new FindTaskChainQuery(taskId));
  }
}
