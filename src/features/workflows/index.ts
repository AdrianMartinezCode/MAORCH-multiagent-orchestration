// Workflows in the feature registry (ADR 0108, 0135): the `read_workflow` tool
// of a turn, /api/workflows and pnpm cli workflows. The code is in the core and
// the adapters (ADR 0206); this entry goes when the registry's static list does.
import { WORKFLOWS_CLI } from "../../adapters/in/cli/workflow/workflow.commands.ts";
import { workflowRoutes } from "../../adapters/in/http/workflow/workflow.routes.ts";
import { WORKFLOWS_TOOLS } from "../../core/engine/workflow-tools/workflow-tools.ts";
import { defineFeature } from "../adapter-types.ts";
import { SHAPES_CLI } from "./adapters/in/cli/shapes.commands.ts";
import { shapeRoutes } from "./adapters/in/http/shape.routes.ts";
import { syncDefaultsAtStart } from "./adapters/in/server/sync-defaults.ts";
import { SHAPES_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { SqliteShapeRepository } from "./adapters/out/sqlite/sqlite-shape.repository.ts";
import type { ShapeRepository } from "./ports/out/shape.repository.ts";

declare module "../types.ts" {
  interface FeatureRepositories {
    shapes: ShapeRepository;
  }
}

export const workflows = defineFeature({
  id: "workflows",
  // The tables of workflow shapes (docs/plan/workflow-graphs/w2-store.md).
  migrations: [SHAPES_MIGRATION],
  stores: (db) => ({ shapes: new SqliteShapeRepository(db) }),
  tools: WORKFLOWS_TOOLS,
  // The workflows it may start, read from the folders when its spec is loaded (ADR 0108).
  context: (spec) => spec.workflowContext ?? "",
  cli: [...WORKFLOWS_CLI, SHAPES_CLI],
  routes: (app, deps) => {
    workflowRoutes(app, deps);
    shapeRoutes(app, deps);
  },
  onStart: ({ features }) => syncDefaultsAtStart(features.shapes.syncDefaults),
});
