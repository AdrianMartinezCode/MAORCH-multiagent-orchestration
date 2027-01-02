// The use cases of workflow shapes
// (docs/plan/workflow-graphs/w2-store.md, "Use cases"). Only the sync of the
// defaults is called yet, at the server's start: the CLI, the routes and the
// agents' tool are later slices.
import type { ListAgentsPort } from "../../core/agent/ports/in/list-agents.port.ts";
import type { ListTeamsPort } from "../../core/agent/ports/in/list-teams.port.ts";
import type { PluginRoots } from "../../core/plugin/domain/model/plugin-root.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import { CoreShapePartsReader } from "./adapters/out/core/core-shape-parts.reader.ts";
import { FsDefaultShapeReader } from "./adapters/out/fs/fs-default-shape.reader.ts";
import { FsPluginShapeReader } from "./adapters/out/fs/fs-plugin-shape.reader.ts";
import { ZodShapeJsonGateway } from "./adapters/out/json/zod-shape-json.gateway.ts";
import { ArchiveShapeUseCase } from "./commands/archive-shape/archive-shape.use-case.ts";
import { ChangeShapeUseCase } from "./commands/change-shape/change-shape.use-case.ts";
import { DefineShapeUseCase } from "./commands/define-shape/define-shape.use-case.ts";
import { PersistShapeUseCase } from "./commands/persist-shape/persist-shape.use-case.ts";
import { SwitchDefaultShapesUseCase } from "./commands/switch-default-shapes/switch-default-shapes.use-case.ts";
import { SyncDefaultShapesUseCase } from "./commands/sync-default-shapes/sync-default-shapes.use-case.ts";
import { SyncPluginShapesUseCase } from "./commands/sync-plugin-shapes/sync-plugin-shapes.use-case.ts";
import type { ArchiveShapePort } from "./ports/in/archive-shape.port.ts";
import type { ChangeShapePort } from "./ports/in/change-shape.port.ts";
import type { DefineShapePort } from "./ports/in/define-shape.port.ts";
import type { GetShapePort } from "./ports/in/get-shape.port.ts";
import type { ListDefaultShapesPort } from "./ports/in/list-default-shapes.port.ts";
import type { ListShapeVersionsPort } from "./ports/in/list-shape-versions.port.ts";
import type { ListShapesPort } from "./ports/in/list-shapes.port.ts";
import type { PersistShapePort } from "./ports/in/persist-shape.port.ts";
import type { ReadPluginShapesPort } from "./ports/in/read-plugin-shapes.port.ts";
import type { SwitchDefaultShapesPort } from "./ports/in/switch-default-shapes.port.ts";
import type { SyncDefaultShapesPort } from "./ports/in/sync-default-shapes.port.ts";
import type { SyncPluginShapesPort } from "./ports/in/sync-plugin-shapes.port.ts";
import type { RunRepository } from "./ports/out/run.repository.ts";
import type { ShapeRepository } from "./ports/out/shape.repository.ts";
import { CheckShapeUseCase } from "./queries/check-shape/check-shape.use-case.ts";
import { GetShapeUseCase } from "./queries/get-shape/get-shape.use-case.ts";
import { ListDefaultShapesUseCase } from "./queries/list-default-shapes/list-default-shapes.use-case.ts";
import { ListShapeVersionsUseCase } from "./queries/list-shape-versions/list-shape-versions.use-case.ts";
import { ListShapesUseCase } from "./queries/list-shapes/list-shapes.use-case.ts";
import { ReadPluginShapesUseCase } from "./queries/read-plugin-shapes/read-plugin-shapes.use-case.ts";

export type ShapeUseCases = {
  define: DefineShapePort;
  change: ChangeShapePort;
  persist: PersistShapePort;
  archive: ArchiveShapePort;
  list: ListShapesPort;
  get: GetShapePort;
  versions: ListShapeVersionsPort;
  syncDefaults: SyncDefaultShapesPort;
  switchDefaults: SwitchDefaultShapesPort;
  listDefaults: ListDefaultShapesPort;
  readPlugins: ReadPluginShapesPort;
  syncPlugins: SyncPluginShapesPort;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    shapes: ShapeUseCases;
  }
}

export function shapeModule({
  shapes,
  runs,
  listAgents,
  listTeams,
  unitOfWork,
  ids,
  clock,
  pluginRoots = [],
  agentsDir,
}: {
  /** The plugins whose shapes are read, and core's `agents/`. */
  pluginRoots?: PluginRoots | undefined;
  agentsDir: string;
  shapes: ShapeRepository;
  /** The runs the listing counts. */
  runs: Pick<RunRepository, "shapeUse">;
  listAgents: ListAgentsPort;
  listTeams: ListTeamsPort;
  unitOfWork: UnitOfWork;
  ids: IdGenerator;
  clock: Clock;
}): ShapeUseCases {
  const json = new ZodShapeJsonGateway();
  const parts = new CoreShapePartsReader(listAgents, listTeams);
  const check = new CheckShapeUseCase(shapes, parts);
  const defaults = new FsDefaultShapeReader();
  const syncDefaults = new SyncDefaultShapesUseCase(
    shapes,
    defaults,
    check,
    unitOfWork,
    ids,
    clock,
  );
  const readPlugins = new ReadPluginShapesUseCase(
    shapes,
    new FsPluginShapeReader(pluginRoots, agentsDir),
    (also) =>
      also
        ? new CheckShapeUseCase(shapes, {
            usableBy: (actor, workspace) => {
              const listed = parts.usableBy(actor, workspace);
              return {
                agents: [...listed.agents, ...also.agents],
                teams: [...listed.teams, ...also.teams],
              };
            },
          })
        : check,
    ids,
    clock,
  );
  return {
    readPlugins,
    syncPlugins: new SyncPluginShapesUseCase(
      shapes,
      readPlugins,
      unitOfWork,
      ids,
      clock,
    ),
    syncDefaults,
    listDefaults: new ListDefaultShapesUseCase(shapes, defaults),
    switchDefaults: new SwitchDefaultShapesUseCase(
      shapes,
      defaults,
      syncDefaults,
      unitOfWork,
    ),
    define: new DefineShapeUseCase(shapes, json, check, unitOfWork, ids, clock),
    change: new ChangeShapeUseCase(shapes, json, check, unitOfWork, clock),
    persist: new PersistShapeUseCase(shapes, check, unitOfWork, ids, clock),
    archive: new ArchiveShapeUseCase(shapes, check, unitOfWork),
    list: new ListShapesUseCase(shapes, runs),
    get: new GetShapeUseCase(shapes, json),
    versions: new ListShapeVersionsUseCase(shapes),
  };
}
