// The stored plans of old adaptive workflow runs (ADR 0120, 0136), to read only:
// shapes and their runs took their place (ADR 0221). The tables, the command
// `pnpm cli plan` and `GET /api/tasks/:id/plan` stay, as the plans are a record.
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../core/task/ports/in/list-subtasks.port.ts";
import { defineFeature } from "../adapter-types.ts";
import type { FeatureRepositories } from "../types.ts";
import { PLANS_CLI } from "./adapters/in/cli/find-task-plan.cli.ts";
import { planRoutes } from "./adapters/in/http/find-task-plan.route.ts";
import { PLANS_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { SqlitePlanRepository } from "./adapters/out/sqlite/sqlite-plan.repository.ts";
import type { FindTaskPlanPort } from "./ports/in/find-task-plan.port.ts";
import { FindTaskPlanUseCase } from "./queries/find-task-plan/find-task-plan.use-case.ts";

export type PlanUseCases = { findTaskPlan: FindTaskPlanPort };

declare module "../types.ts" {
  interface FeatureUseCases {
    plans: PlanUseCases;
  }
}

/** The plans' one query, built once per process. */
export function planModule({
  store,
  findTaskChain,
  listSubtasks,
}: {
  store: Pick<FeatureRepositories, "plans">;
  findTaskChain: FindTaskChainPort;
  listSubtasks: ListSubtasksPort;
}): PlanUseCases {
  return {
    findTaskPlan: new FindTaskPlanUseCase(
      store.plans,
      findTaskChain,
      listSubtasks,
    ),
  };
}

export const plans = defineFeature({
  id: "plans",
  migrations: [PLANS_MIGRATION],
  stores: (db) => ({ plans: new SqlitePlanRepository(db) }),
  cli: PLANS_CLI,
  routes: planRoutes,
});
