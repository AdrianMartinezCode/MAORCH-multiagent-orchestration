// Default files in a temp folder, and the use cases that read them.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import type { UnitOfWork } from "../../../../src/core/shared/unit-of-work.ts";
import { FsDefaultShapeReader } from "../../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";
import { SwitchDefaultShapesCommand } from "../../../../src/features/workflows/commands/switch-default-shapes/switch-default-shapes.command.ts";
import { SwitchDefaultShapesUseCase } from "../../../../src/features/workflows/commands/switch-default-shapes/switch-default-shapes.use-case.ts";
import { SyncDefaultShapesCommand } from "../../../../src/features/workflows/commands/sync-default-shapes/sync-default-shapes.command.ts";
import { SyncDefaultShapesUseCase } from "../../../../src/features/workflows/commands/sync-default-shapes/sync-default-shapes.use-case.ts";
import type { ShapeActor } from "../../../../src/features/workflows/domain/model/shape-access.ts";
import type { ShapeRepository } from "../../../../src/features/workflows/ports/out/shape.repository.ts";
import { ImmediateUnitOfWork } from "../../fakes/immediate-unit-of-work.ts";
import { InMemoryShapeRepository } from "../../fakes/in-memory-shape.repository.ts";
import { content, human, nesting, world } from "./shape-use-cases.ts";

export function defaultsFolder() {
  const folder = mkdtempSync(join(tmpdir(), "default-shapes-"));
  const raw = (file: string, text: string) =>
    writeFileSync(join(folder, file), text);
  return {
    folder,
    raw,
    /** `<name>.json` with `shape`, which is `content` of that name if left out. */
    write(
      name: string,
      shape: unknown = content({ name }),
      wrapper: Record<string, unknown> = {},
    ) {
      raw(`${name}.json`, JSON.stringify({ ...wrapper, shape }));
    },
    remove: (name: string) => rmSync(join(folder, `${name}.json`)),
    dispose: () => rmSync(folder, { recursive: true, force: true }),
  };
}

/**
 * Makes the wired reader read `folder`, until mocks are restored. A spy, since
 * the test setup imports the wiring before any `vi.mock` of the reader applies.
 */
export function readDefaultsFrom(folder: string): void {
  const real = FsDefaultShapeReader.prototype.all;
  const there = new FsDefaultShapeReader(folder);
  vi.spyOn(FsDefaultShapeReader.prototype, "all").mockImplementation(() =>
    real.call(there),
  );
}

export function defaultsWorld(
  shapes: ShapeRepository = new InMemoryShapeRepository(),
  unitOfWork: UnitOfWork = new ImmediateUnitOfWork(),
) {
  const files = defaultsFolder();
  const base = world(shapes, unitOfWork);
  let made = 0;
  const reader = new FsDefaultShapeReader(files.folder);
  const sync = new SyncDefaultShapesUseCase(
    shapes,
    reader,
    base.check,
    unitOfWork,
    { uuid: () => `default-${++made}` },
    { now: () => Date.parse("2027-01-01T00:00:00.000Z") },
  );
  const switching = new SwitchDefaultShapesUseCase(
    shapes,
    reader,
    sync,
    unitOfWork,
  );
  return {
    ...base,
    files,
    sync,
    run: () => sync.execute(new SyncDefaultShapesCommand()),
    turn: (name: string | null, on: boolean, actor: ShapeActor = human) =>
      switching.execute(new SwitchDefaultShapesCommand(actor, name, on)),
    /** The stored shape of maorch with that name. */
    stored: (name: string) =>
      shapes.list().find((s) => s.name === name && s.origin.kind === "maorch"),
  };
}

/** `outer-flow`, whose step runs `shape` and goes on by its end `on`. */
export function outerOn(on: string, shape = "review-loop") {
  return nesting(shape, {
    nodes: [
      { id: "n", kind: "workflow", shape, outcomes: [on] },
      { id: "done", kind: "end", name: "done", result: "success" },
    ],
    edges: [{ from: "n", to: "done", on }],
  });
}

/** Each name once, sorted. */
export const named = (problems: readonly { readonly name: string }[]) =>
  [...new Set(problems.map((p) => p.name))].sort();
