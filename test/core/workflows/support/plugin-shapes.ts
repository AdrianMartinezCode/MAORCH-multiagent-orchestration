// A plugin repo on disk, and the use cases that bring its shapes into a store.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { FsPluginShapeReader } from "../../../../src/features/workflows/adapters/out/fs/fs-plugin-shape.reader.ts";
import { SyncPluginShapesCommand } from "../../../../src/features/workflows/commands/sync-plugin-shapes/sync-plugin-shapes.command.ts";
import { SyncPluginShapesUseCase } from "../../../../src/features/workflows/commands/sync-plugin-shapes/sync-plugin-shapes.use-case.ts";
import type { ShapeRepository } from "../../../../src/features/workflows/ports/out/shape.repository.ts";
import { CheckShapeUseCase } from "../../../../src/features/workflows/queries/check-shape/check-shape.use-case.ts";
import { ReadPluginShapesUseCase } from "../../../../src/features/workflows/queries/read-plugin-shapes/read-plugin-shapes.use-case.ts";
import {
  pluginRepo,
  rootOf,
  write,
} from "../../../features/workflows/plugin-fixture.ts";
import { ImmediateUnitOfWork } from "../../fakes/immediate-unit-of-work.ts";
import { InMemoryShapeRepository } from "../../fakes/in-memory-shape.repository.ts";

export function pluginWorld(
  extra: Record<string, string> = {},
  shapes: ShapeRepository = new InMemoryShapeRepository(),
) {
  const repo = pluginRepo(extra);
  const repos = [repo];
  const loaded = () => repos.map(rootOf);
  const reader = new FsPluginShapeReader(loaded);
  const check = new CheckShapeUseCase(shapes, {
    usableBy: () => ({
      agents: ["builder", "audio.dev", "audio.checker"],
      teams: [],
    }),
  });
  let made = 0;
  const ids = { uuid: () => `plugin-${++made}` };
  const clock = { now: () => Date.parse("2027-01-01T00:00:00.000Z") };
  const read = new ReadPluginShapesUseCase(
    shapes,
    reader,
    () => check,
    ids,
    clock,
  );
  const sync = new SyncPluginShapesUseCase(
    shapes,
    read,
    new ImmediateUnitOfWork(),
    ids,
    clock,
  );
  return {
    repo,
    repos,
    shapes,
    check,
    read,
    run: () => sync.execute(new SyncPluginShapesCommand()),
    write: (files: Record<string, string>) => write(repo, files),
    remove: (path: string) =>
      rmSync(join(repo, path), { recursive: true, force: true }),
    held: (name: string) => shapes.list().find((s) => s.name === name),
    active: () =>
      shapes
        .list({ statuses: ["active"] })
        .map((s) => s.name)
        .sort(),
  };
}
