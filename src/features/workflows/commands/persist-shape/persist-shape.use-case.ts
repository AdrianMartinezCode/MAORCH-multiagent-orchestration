// `persist-shape`: a persistent shape from an ephemeral one, which stays as it
// is.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ShapeNotFoundError } from "../../domain/errors/shape-not-found.error.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import { Shape } from "../../domain/model/shape.ts";
import { persistProblem, seeProblem } from "../../domain/model/shape-access.ts";
import {
  findShape,
  takenProblem,
  textProblems,
} from "../../domain/model/shape-name.ts";
import { authorOf } from "../../domain/model/shape-write.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { PersistShapePort } from "../../ports/in/persist-shape.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";
import type { PersistShapeCommand } from "./persist-shape.command.ts";

export class PersistShapeUseCase implements PersistShapePort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "add" | "get" | "list">,
    private readonly check: CheckShapePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: PersistShapeCommand): Shape {
    return this.unitOfWork.run(() => this.persist(command));
  }

  private persist(command: PersistShapeCommand): Shape {
    const { by, ref, name, scope, dryRun } = command;
    const { actor, tainted, approved } = by;
    const summaries = this.shapes.list();
    const visible = summaries.filter((s) => !seeProblem(s, actor));
    const project = actor.kind === "agent" ? actor.project : null;
    const found = findShape(ref, visible, project);
    const original = "shape" in found && this.shapes.get(found.shape.id);
    if (!original) {
      throw new ShapeNotFoundError("problem" in found ? found.problem : ref);
    }
    const persistent = summaries.filter((s) => s.lifetime === "persistent");
    const rules = (
      as: { name: string; scope: Shape["scope"] },
      nested: Parameters<typeof persistProblem>[1]["nested"],
    ) =>
      persistProblem(original, {
        actor,
        approved,
        tainted,
        ...as,
        nested,
        shapes: persistent,
      });
    // A persistent one has nothing else to be told.
    if (original.lifetime === "persistent") {
      const problem = rules(original, []) as string;
      throw new ShapeRefusedError([{ at: "shape", problem }]);
    }

    const { origin: _, ...author } = authorOf(by, this.clock.now());
    const candidate = Shape.copy(original, {
      ...author,
      // The text stays its writer's, whoever makes it persistent.
      origin: original.origin,
      id: this.ids.uuid(),
      name: name ?? original.name,
      scope: scope ?? original.scope,
      lifetime: "persistent",
      status: "active",
      madeFrom: { id: original.id, version: original.version },
    });
    const checked = this.check.execute(
      new CheckShapeQuery(actor, candidate, by.workspace),
    );
    const problems: GraphProblem[] = [
      ...textProblems({ name: candidate.name }),
      ...checked.problems,
    ];
    const taken = takenProblem(candidate.name, candidate.scope, persistent);
    if (taken) problems.push({ at: "name", problem: taken });
    const refused = rules(candidate, checked.nested);
    if (refused) problems.push({ at: "shape", problem: refused });

    if (problems.length > 0) throw new ShapeRefusedError(problems);
    if (!dryRun) this.shapes.add(candidate);
    return candidate;
  }
}
