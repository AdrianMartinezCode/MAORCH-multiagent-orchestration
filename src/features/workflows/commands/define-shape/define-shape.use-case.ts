// `define-shape`: checks a graph and stores version 1.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { InvalidShapeError } from "../../domain/errors/invalid-shape.error.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import {
  Shape,
  type ShapeFields,
  type ShapeScope,
} from "../../domain/model/shape.ts";
import { persistProblem } from "../../domain/model/shape-access.ts";
import {
  scopeProblem,
  takenProblem,
  textProblems,
} from "../../domain/model/shape-name.ts";
import { authorOf } from "../../domain/model/shape-write.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { DefineShapePort } from "../../ports/in/define-shape.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";
import type { DefineShapeCommand } from "./define-shape.command.ts";

export class DefineShapeUseCase implements DefineShapePort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "add" | "list">,
    private readonly json: ShapeJsonGateway,
    private readonly check: CheckShapePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: DefineShapeCommand): Shape {
    return this.unitOfWork.run(() => this.define(command));
  }

  private define(command: DefineShapeCommand): Shape {
    const { by, content, lifetime, scope, dryRun, held } = command;
    const read = this.json.read(content);
    const draft = "draft" in read ? read.draft : undefined;
    const texts = "draft" in read ? read.draft : read.texts;
    const problems: GraphProblem[] = [
      ...("problems" in read ? read.problems : []),
      ...textProblems(texts),
    ];
    const { actor } = by;
    const own: ShapeScope =
      actor.kind === "agent" && actor.project !== null
        ? `project:${actor.project}`
        : "global";
    if (lifetime === "ephemeral" && scope !== undefined) {
      problems.push({
        at: "scope",
        problem: "Only a persistent shape chooses its scope; leave it out.",
      });
    }
    const noScope = scope === undefined ? undefined : scopeProblem(scope);
    if (noScope) problems.push({ at: "scope", problem: noScope });
    const candidate = this.built(problems, {
      name: "",
      title: "",
      description: "",
      whenToUse: "",
      notFor: "",
      ...texts,
      // Never stored: a draft that does not read is refused.
      graph: draft?.graph ?? { start: "", nodes: [], edges: [] },
      ...authorOf(by, this.clock.now()),
      id: this.ids.uuid(),
      lifetime,
      status: "active",
      scope: lifetime === "persistent" ? (scope ?? own) : own,
      ...(lifetime === "ephemeral" && actor.kind === "agent"
        ? { topTask: actor.topTask }
        : {}),
    });
    const checked =
      draft && candidate
        ? this.check.execute(
            new CheckShapeQuery(
              actor,
              candidate,
              by.workspace,
              undefined,
              false,
              held,
            ),
          )
        : { problems: [], nested: [] };
    problems.push(...checked.problems);

    if (candidate && lifetime === "persistent") {
      const persistent = this.shapes.list({ lifetimes: ["persistent"] });
      const { name } = candidate;
      // One may define a persistent shape who could also persist it.
      const refused = persistProblem(
        {
          ...candidate,
          lifetime: "ephemeral",
          topTask: actor.kind === "agent" ? actor.topTask : "",
        },
        {
          actor,
          approved: by.approved,
          tainted: by.tainted,
          name,
          scope: candidate.scope,
          nested: checked.nested,
          shapes: persistent,
        },
      );
      if (refused) problems.push({ at: "shape", problem: refused });
      const taken = takenProblem(name, candidate.scope, persistent);
      if (taken) problems.push({ at: "name", problem: taken });
    }

    if (!candidate || problems.length > 0) {
      throw new ShapeRefusedError(problems);
    }
    if (!dryRun) this.shapes.add(candidate);
    return candidate;
  }

  private built(
    problems: GraphProblem[],
    fields: ShapeFields,
  ): Shape | undefined {
    try {
      return Shape.create(fields);
    } catch (e) {
      if (!(e instanceof InvalidShapeError)) throw e;
      problems.push({ at: "lifetime", problem: e.message });
      return undefined;
    }
  }
}
