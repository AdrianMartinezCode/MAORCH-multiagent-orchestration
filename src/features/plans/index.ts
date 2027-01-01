// The plans of adaptive workflow runs (ADR 0120) as a feature module (ADR
// 0136): get_plan, set_plan and update_plan. The plans store is the feature's
// (`ports/out/plan.repository.ts`, `adapters/out/sqlite/`), and so are the plan
// view and the adaptive kind's reader; the adaptive settings stay in core, where
// the workflow library reads them.
import type { CheckAgentExistsPort } from "../../core/agent/ports/in/check-agent-exists.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../core/task/ports/in/list-subtasks.port.ts";
import type { RecordTaskEventPort } from "../../core/task/ports/in/record-task-event.port.ts";
import type { WorkflowRepository } from "../../core/workflow/ports/out/workflow.repository.ts";
import { defineFeature } from "../adapter-types.ts";
import type { FeatureRepositories } from "../types.ts";
import { PLANS_CLI } from "./adapters/in/cli/find-task-plan.cli.ts";
import { planRoutes } from "./adapters/in/http/find-task-plan.route.ts";
import { PLAN_TOOLS } from "./adapters/in/turn/plan.tools.ts";
import { DefinitionsPlanWorkflowReader } from "./adapters/out/definitions/definitions-plan-workflow.reader.ts";
import { PLANS_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { SqliteAdaptiveWorkflowKindReader } from "./adapters/out/sqlite/sqlite-adaptive-workflow-kind.reader.ts";
import { SqlitePlanRepository } from "./adapters/out/sqlite/sqlite-plan.repository.ts";
import { AnswerPlanUseCase } from "./commands/answer-plan/answer-plan.use-case.ts";
import { MarkPlanStepUseCase } from "./commands/mark-plan-step/mark-plan-step.use-case.ts";
import { SetPlanUseCase } from "./commands/set-plan/set-plan.use-case.ts";
import type { AnswerPlanPort } from "./ports/in/answer-plan.port.ts";
import type { FindTaskPlanPort } from "./ports/in/find-task-plan.port.ts";
import type { GetPlanPort } from "./ports/in/get-plan.port.ts";
import type { MarkPlanStepPort } from "./ports/in/mark-plan-step.port.ts";
import type { SetPlanPort } from "./ports/in/set-plan.port.ts";
import { FindTaskPlanUseCase } from "./queries/find-task-plan/find-task-plan.use-case.ts";
import { ViewPlanUseCase } from "./queries/view-plan/view-plan.use-case.ts";
import { GetPlanUseCase } from "./queries/get-plan/get-plan.use-case.ts";

export type PlanUseCases = {
  get: GetPlanPort;
  set: SetPlanPort;
  markStep: MarkPlanStepPort;
  answer: AnswerPlanPort;
  findTaskPlan: FindTaskPlanPort;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    plans: PlanUseCases;
  }
}

/** The plans' use cases, built once per process. */
export function planModule({
  store,
  workflows,
  agents,
  findTaskChain,
  listSubtasks,
  recordTaskEvent,
  unitOfWork,
  clock,
}: {
  unitOfWork: UnitOfWork;
  clock: Clock;
  store: Pick<FeatureRepositories, "plans">;
  workflows: Pick<WorkflowRepository, "workflows" | "workflow">;
  agents: { exists: CheckAgentExistsPort };
  findTaskChain: FindTaskChainPort;
  listSubtasks: ListSubtasksPort;
  recordTaskEvent: RecordTaskEventPort;
}): PlanUseCases {
  const { plans: repository } = store;
  const viewPlan = new ViewPlanUseCase(findTaskChain, listSubtasks);
  const writes = [repository, viewPlan] as const;
  const definitions = new DefinitionsPlanWorkflowReader(workflows);
  return {
    get: new GetPlanUseCase(repository, findTaskChain, viewPlan, definitions),
    set: new SetPlanUseCase(
      ...writes,
      listSubtasks,
      recordTaskEvent,
      agents.exists,
      unitOfWork,
      clock,
    ),
    markStep: new MarkPlanStepUseCase(...writes, recordTaskEvent, unitOfWork),
    answer: new AnswerPlanUseCase(...writes, recordTaskEvent, unitOfWork),
    findTaskPlan: new FindTaskPlanUseCase(repository, viewPlan, definitions),
  };
}

export const plans = defineFeature({
  id: "plans",
  tools: PLAN_TOOLS,
  workflowKinds: {
    adaptive: (deps) => new SqliteAdaptiveWorkflowKindReader(deps),
  },
  migrations: [PLANS_MIGRATION],
  stores: (db) => ({ plans: new SqlitePlanRepository(db) }),
  cli: PLANS_CLI,
  routes: planRoutes,
  dependsOn: ["workflows"],
});
