// `change-shape`: checks and stores the next version. The old graph is not read,
// so a shape that no longer reads can be changed into one that does.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ShapeNotFoundError } from "../../domain/errors/shape-not-found.error.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import { Shape } from "../../domain/model/shape.ts";
import { changeProblem, seeProblem } from "../../domain/model/shape-access.ts";
import { findForActor, textProblems } from "../../domain/model/shape-name.ts";
import { authorOf } from "../../domain/model/shape-write.ts";
import type { ChangeShapePort } from "../../ports/in/change-shape.port.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";
import type { ChangeShapeCommand } from "./change-shape.command.ts";

export class ChangeShapeUseCase implements ChangeShapePort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "addVersion" | "list">,
    private readonly json: ShapeJsonGateway,
    private readonly check: CheckShapePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: ChangeShapeCommand): Shape {
    return this.unitOfWork.run(() => this.change(command));
  }

  private change(command: ChangeShapeCommand): Shape {
    const { by, ref, version, content } = command;
    const { actor, tainted } = by;
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    const found = findForActor(ref, visible, actor);
    if ("problem" in found) throw new ShapeNotFoundError(found.problem);
    const { shape } = found;

    const read = this.json.read(content);
    const texts = "draft" in read ? read.draft : read.texts;
    const { name, ...others } = texts;
    const problems: GraphProblem[] = [
      ...("problems" in read ? read.problems : []),
      ...textProblems(others),
    ];
    if (name !== undefined && name !== shape.name) {
      problems.push({
        at: "name",
        problem: `A new version keeps the name \`${shape.name}\`; define a new shape for another name.`,
      });
    }
    const stale = version !== shape.version;
    if (stale) {
      problems.push({
        at: "version",
        problem: `\`${shape.name}\` is at version ${shape.version}, not ${version}; read it again and change that.`,
      });
    }

    const author = authorOf(by, this.clock.now());
    let candidate: Shape | undefined;
    if ("draft" in read) {
      const { name: _, ...changed } = read.draft;
      candidate = {
        ...shape,
        ...changed,
        ...author,
        tainted: shape.tainted || tainted,
        version: shape.version + 1,
      } as Shape;
    }
    const checked = candidate
      ? this.check.execute(new CheckShapeQuery(actor, candidate, by.workspace))
      : { problems: [], nested: [] };
    problems.push(...checked.problems);
    const refused = changeProblem(shape, {
      actor,
      tainted,
      nested: checked.nested,
    });
    if (refused) problems.push({ at: "shape", problem: refused });

    if (!("draft" in read) || problems.length > 0) {
      throw new ShapeRefusedError(problems, stale ? "conflict" : "invalid");
    }
    const { name: _, ...changed } = read.draft;
    // The summary stands for the shape: the change brings the whole content.
    const next = Shape.newVersion(shape as Shape, { ...author, ...changed });
    if (!command.dryRun) this.shapes.addVersion(next);
    return next;
  }
}
