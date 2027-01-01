// The plans of adaptive workflow runs (ADR 0120) as a feature module (ADR
// 0136): get_plan, set_plan and update_plan. The plans store is the feature's
// (`ports/store.ts`, `adapters/out/sqlite/sqlite.ts`), and so are the plan view and the
// adaptive kind's runtime (`app/adaptive-kind.ts`); the adaptive settings stay
// in core, where the workflow library reads them.
import { defineFeature } from "../adapter-types.ts";
import { PLANS_CLI } from "./adapters/in/cli/cli.ts";
import { planRoutes } from "./adapters/in/http/route.ts";
import { PLANS_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { SqlitePlanRepository } from "./adapters/out/sqlite/sqlite-plan.repository.ts";
import { adaptiveRuntime } from "./app/adaptive-kind.ts";
import { PLAN_TOOLS } from "./app/tool.ts";

export const plans = defineFeature({
  id: "plans",
  tools: PLAN_TOOLS,
  workflowKinds: { adaptive: adaptiveRuntime },
  migrations: [PLANS_MIGRATION],
  stores: (db) => ({ plans: new SqlitePlanRepository(db) }),
  cli: PLANS_CLI,
  routes: planRoutes,
  dependsOn: ["workflows"],
});
