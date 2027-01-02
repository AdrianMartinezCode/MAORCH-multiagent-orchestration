// Workflows in the feature registry (ADR 0108, 0135): the `read_workflow` tool
// of a turn, /api/workflows and pnpm cli workflows. The code is in the core and
// the adapters (ADR 0206); this entry goes when the registry's static list does.
import { WORKFLOWS_CLI } from "../../adapters/in/cli/workflow/workflow.commands.ts";
import { workflowRoutes } from "../../adapters/in/http/workflow/workflow.routes.ts";
import { WORKFLOWS_TOOLS } from "../../core/engine/workflow-tools/workflow-tools.ts";
import type { TaskPlaceReader } from "../../core/task/ports/out/task-place.reader.ts";
import type { ShapeRunsReader } from "../../core/workflow/ports/out/shape-runs.reader.ts";
import { defineFeature } from "../adapter-types.ts";
import { SHAPES_CLI } from "./adapters/in/cli/shapes.commands.ts";
import { runRoutes } from "./adapters/in/http/run.routes.ts";
import { shapeRoutes } from "./adapters/in/http/shape.routes.ts";
import { startRunTimer } from "./adapters/in/server/run-timer.ts";
import { syncDefaultsAtStart } from "./adapters/in/server/sync-defaults.ts";
import { FsDefaultShapeReader } from "./adapters/out/fs/fs-default-shape.reader.ts";
import { startPluginShapeSync } from "./adapters/in/server/sync-plugins.ts";
import { FINISH_NODE_TOOL } from "./adapters/in/turn/finish-node.tool.ts";
import { WORKFLOW_TOOL } from "./adapters/in/turn/workflow.tool.ts";
import { SHAPES_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { RUNS_MIGRATION } from "./adapters/out/sqlite/run-migration.ts";
import { SqliteRunRepository } from "./adapters/out/sqlite/sqlite-run.repository.ts";
import { SqliteShapeRepository } from "./adapters/out/sqlite/sqlite-shape.repository.ts";
import { SqliteShapeRunsReader } from "./adapters/out/sqlite/sqlite-shape-runs.reader.ts";
import { SqliteTaskPlaceReader } from "./adapters/out/sqlite/sqlite-task-place.reader.ts";
import { runsHold, stepHold } from "./domain/model/run-tree.ts";
import type { RunRepository } from "./ports/out/run.repository.ts";
import type { ShapeRepository } from "./ports/out/shape.repository.ts";

declare module "../types.ts" {
  interface FeatureRepositories {
    shapes: ShapeRepository;
    workflowRuns: RunRepository;
    /** What labels, titles, the sweep and the scorecard ask about tasks. */
    taskPlaces: TaskPlaceReader;
    /** The shapes and runs of the page's workflow routes. */
    shapeRuns: ShapeRunsReader;
  }
}

export const workflows = defineFeature({
  id: "workflows",
  // The tables of workflow shapes (docs/plan/workflow-graphs/w2-store.md) and
  // of runs (w4-engine.md).
  migrations: [SHAPES_MIGRATION, RUNS_MIGRATION],
  stores: (db) => ({
    shapes: new SqliteShapeRepository(db),
    workflowRuns: new SqliteRunRepository(db),
    taskPlaces: new SqliteTaskPlaceReader(db),
    shapeRuns: new SqliteShapeRunsReader(db, () =>
      new FsDefaultShapeReader().all().map((file) => file.name),
    ),
  }),
  tools: [...WORKFLOWS_TOOLS, WORKFLOW_TOOL, FINISH_NODE_TOOL],
  // A task is not over while it has an open run.
  // The task of a step is not over before `finish_node` either.
  holdsTask: ({ workflowRuns }, task) =>
    runsHold(workflowRuns.ofOwnerTask(task.id)) ??
    stepHold(workflowRuns.attemptOfTask(task.id)),
  // The workflows it may start, read from the folders when its spec is loaded (ADR 0108).
  context: (spec) => spec.workflowContext ?? "",
  cli: [...WORKFLOWS_CLI, SHAPES_CLI],
  routes: (app, deps) => {
    workflowRoutes(app, deps);
    shapeRoutes(app, deps);
    runRoutes(app, deps);
  },
  onStart: ({ features }) => {
    syncDefaultsAtStart(features.shapes.syncDefaults);
    // After the defaults, which a plugin's shape may nest.
    const stopPlugins = startPluginShapeSync(features.shapes.syncPlugins);
    const stopRuns = startRunTimer(features.runs.advanceOpen);
    return async () => {
      stopPlugins();
      await stopRuns();
    };
  },
});
