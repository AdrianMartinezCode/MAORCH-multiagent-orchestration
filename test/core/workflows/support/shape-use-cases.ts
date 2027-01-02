// The use cases of shapes, wired for the `*-shape*` tests.

import type { UnitOfWork } from "../../../../src/core/shared/unit-of-work.ts";
import { ZodShapeJsonGateway } from "../../../../src/features/workflows/adapters/out/json/zod-shape-json.gateway.ts";
import { ArchiveShapeUseCase } from "../../../../src/features/workflows/commands/archive-shape/archive-shape.use-case.ts";
import { ChangeShapeUseCase } from "../../../../src/features/workflows/commands/change-shape/change-shape.use-case.ts";
import { DefineShapeUseCase } from "../../../../src/features/workflows/commands/define-shape/define-shape.use-case.ts";
import { ExpireShapesUseCase } from "../../../../src/features/workflows/commands/expire-shapes/expire-shapes.use-case.ts";
import { PersistShapeUseCase } from "../../../../src/features/workflows/commands/persist-shape/persist-shape.use-case.ts";
import { ShapeRefusedError } from "../../../../src/features/workflows/domain/errors/shape-refused.error.ts";
import type { ShapeActor } from "../../../../src/features/workflows/domain/model/shape-access.ts";
import type { ShapeRequester } from "../../../../src/features/workflows/domain/model/shape-request.ts";
import type { OwnerTask } from "../../../../src/features/workflows/ports/out/owner-task.reader.ts";
import type { ShapeRepository } from "../../../../src/features/workflows/ports/out/shape.repository.ts";
import type { ShapePartsReader } from "../../../../src/features/workflows/ports/out/shape-parts.reader.ts";
import { CheckShapeUseCase } from "../../../../src/features/workflows/queries/check-shape/check-shape.use-case.ts";
import { GetShapeUseCase } from "../../../../src/features/workflows/queries/get-shape/get-shape.use-case.ts";
import { ListShapesUseCase } from "../../../../src/features/workflows/queries/list-shapes/list-shapes.use-case.ts";
import { ImmediateUnitOfWork } from "../../fakes/immediate-unit-of-work.ts";
import { InMemoryRunRepository } from "../../fakes/in-memory-run.repository.ts";
import { InMemoryShapeRepository } from "../../fakes/in-memory-shape.repository.ts";

export const human: ShapeActor = { kind: "human" };

export const builder: ShapeActor = {
  kind: "agent",
  agent: "builder",
  topTask: "t1",
  project: "p1",
};

export function by(
  actor: ShapeActor = builder,
  tainted = false,
): ShapeRequester {
  return { actor, tainted };
}

export const json = new ZodShapeJsonGateway();

const parts: ShapePartsReader = {
  usableBy: () => ({ agents: ["builder", "reviewer"], teams: ["team:dev"] }),
};

export function world(
  shapes: ShapeRepository = new InMemoryShapeRepository(),
  unitOfWork: UnitOfWork = new ImmediateUnitOfWork(),
) {
  let made = 0;
  const ids = { uuid: () => `id-${++made}` };
  const clock = { now: () => Date.parse("2027-01-01T00:00:00.000Z") };
  const check = new CheckShapeUseCase(shapes, parts);
  const runs = new InMemoryRunRepository();
  return {
    shapes,
    check,
    define: new DefineShapeUseCase(shapes, json, check, unitOfWork, ids, clock),
    change: new ChangeShapeUseCase(shapes, json, check, unitOfWork, clock),
    persist: new PersistShapeUseCase(shapes, check, unitOfWork, ids, clock),
    archive: new ArchiveShapeUseCase(shapes, check, unitOfWork),
    // The tree of `t1` has ended and no run is open.
    expire: new ExpireShapesUseCase(
      shapes,
      unitOfWork,
      {
        find: (id) =>
          id === "t1" ? ({ state: "completed" } as OwnerTask) : null,
      },
      { openRuns: () => [], graphs: () => [] },
    ),
    runs,
    list: new ListShapesUseCase(shapes, runs),
    get: new GetShapeUseCase(shapes, json),
  };
}

export const agentStep = {
  id: "a",
  kind: "agent",
  agent: "builder",
  instructions: "Do it",
  outcomes: ["done"],
};

const endStep = (name: string) => ({
  id: name,
  kind: "end",
  name,
  result: "success",
});

/** The JSON of a shape: a -> done. */
export function content(extra: Record<string, unknown> = {}) {
  return {
    name: "review-loop",
    title: "Review loop",
    description: "Builds and reviews",
    when_to_use: "A change",
    not_for: "A question",
    start: "a",
    nodes: [agentStep, endStep("done")],
    edges: [{ from: "a", to: "done", on: "done" }],
    ...extra,
  };
}

/** `content` whose end has another name, which breaks a shape nesting it. */
export function endRenamed(extra: Record<string, unknown> = {}) {
  return content({
    nodes: [agentStep, endStep("finished")],
    edges: [{ from: "a", to: "finished", on: "done" }],
    ...extra,
  });
}

/** The JSON of a shape whose one step `n` runs the shape `shape`. */
export function nesting(shape: string, extra: Record<string, unknown> = {}) {
  return content({
    name: "outer-flow",
    start: "n",
    nodes: [
      { id: "n", kind: "workflow", shape, outcomes: ["done"] },
      endStep("done"),
    ],
    edges: [{ from: "n", to: "done", on: "done" }],
    ...extra,
  });
}

export function refusal(work: () => unknown) {
  try {
    work();
  } catch (error) {
    if (error instanceof ShapeRefusedError) return error.problems;
    throw error;
  }
  throw new Error("expected a refusal");
}

export const places = (problems: ReturnType<typeof refusal>) =>
  problems.map((p) => p.at);

export const told = (problems: ReturnType<typeof refusal>) =>
  problems.map((p) => `${p.at}: ${p.problem}`).join("\n");
