// `archive-shape`: takes a persistent shape out of use, or back in. A shape that
// comes back is checked again, since what it nests may have changed meanwhile.
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ShapeNotFoundError } from "../../domain/errors/shape-not-found.error.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import { Shape, type ShapeSummary } from "../../domain/model/shape.ts";
import {
  archiveProblem,
  changeProblem,
  defaultProblem,
  inUse,
  seeProblem,
} from "../../domain/model/shape-access.ts";
import {
  findShape,
  resolveShape,
  takenProblem,
} from "../../domain/model/shape-name.ts";
import {
  nestedRefs,
  projectOfScope,
} from "../../domain/model/shape-nesting.ts";
import type { ArchiveShapePort } from "../../ports/in/archive-shape.port.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";
import type { ArchiveShapeCommand } from "./archive-shape.command.ts";

export class ArchiveShapeUseCase implements ArchiveShapePort {
  constructor(
    private readonly shapes: Pick<
      ShapeRepository,
      "get" | "list" | "setStatus"
    >,
    private readonly check: CheckShapePort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: ArchiveShapeCommand): ShapeSummary {
    return this.unitOfWork.run(() => this.move(command));
  }

  private move({ by, ref, restore }: ArchiveShapeCommand): ShapeSummary {
    const { actor, tainted } = by;
    // An archived shape is hidden from agents: here one sees those it may change.
    const visible = this.shapes
      .list()
      .filter(
        (s) =>
          !seeProblem(s, actor) ||
          (s.status === "archived" &&
            !changeProblem(inUse(s), { actor, tainted: false, nested: [] })),
      );
    const project = actor.kind === "agent" ? actor.project : null;
    const found = findShape(
      ref,
      visible,
      project,
      restore ? "archived" : "in-use",
    );
    if ("problem" in found) throw new ShapeNotFoundError(found.problem);
    const { shape } = found;
    const moved = restore ? Shape.restore(shape) : Shape.archive(shape);
    const changes = "shape" in moved && moved.shape !== shape;

    const refused =
      defaultProblem(shape) ??
      archiveProblem(shape, {
        actor,
        tainted,
        nestedBy: restore || !changes ? [] : this.nesting(shape, visible),
      });
    const problems: GraphProblem[] = [
      ...(refused ? [{ at: "shape", problem: refused }] : []),
      ...(restore && changes ? this.returning(shape, by) : []),
    ];
    if (problems.length > 0) throw new ShapeRefusedError(problems);
    if (!changes) return shape;
    this.shapes.setStatus(shape, moved.shape.status);
    return moved.shape;
  }

  /** The active persistent shapes with a node that means `target`. */
  private nesting(
    target: ShapeSummary,
    shapes: readonly ShapeSummary[],
  ): readonly ShapeSummary[] {
    return shapes.filter((s) => {
      if (
        s.id === target.id ||
        s.lifetime !== "persistent" ||
        s.status !== "active"
      ) {
        return false;
      }
      const refs = this.graphOf(s.id);
      return (refs ? nestedRefs(refs) : []).some((ref) => {
        const meant = resolveShape(ref, shapes, projectOfScope(s.scope));
        return "shape" in meant && meant.shape.id === target.id;
      });
    });
  }

  /** What stands against `shape` being active again. */
  private returning(
    shape: ShapeSummary,
    { actor, workspace }: ArchiveShapeCommand["by"],
  ): readonly GraphProblem[] {
    const held = this.shapes.get(shape.id) as Shape;
    const candidate = { ...held, status: "active" } as Shape;
    const taken = takenProblem(
      shape.name,
      shape.scope,
      this.shapes.list({ lifetimes: ["persistent"] }),
    );
    return [
      ...(taken ? [{ at: "name", problem: taken }] : []),
      ...this.check.execute(new CheckShapeQuery(actor, candidate, workspace))
        .problems,
    ];
  }

  /** A shape that no longer reads is not known to nest anything. */
  private graphOf(id: string): Shape["graph"] | undefined {
    try {
      return this.shapes.get(id)?.graph;
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return undefined;
    }
  }
}
