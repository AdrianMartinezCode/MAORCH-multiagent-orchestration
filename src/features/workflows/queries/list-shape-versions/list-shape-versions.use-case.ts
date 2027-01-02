// `list-shape-versions`: who made each version of a shape, and when.
import { ShapeNotFoundError } from "../../domain/errors/shape-not-found.error.ts";
import { seeProblem } from "../../domain/model/shape-access.ts";
import { findForActor, refFor } from "../../domain/model/shape-name.ts";
import type { ShapeHistory } from "../../domain/model/shape-request.ts";
import type { ListShapeVersionsPort } from "../../ports/in/list-shape-versions.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ListShapeVersionsQuery } from "./list-shape-versions.query.ts";

export class ListShapeVersionsUseCase implements ListShapeVersionsPort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "list" | "versions">,
  ) {}

  execute({ actor, ref }: ListShapeVersionsQuery): ShapeHistory {
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    const found = findForActor(ref, visible, actor);
    if ("problem" in found) throw new ShapeNotFoundError(found.problem);
    const { id, version } = found.shape;
    return {
      ref: refFor(found.shape, visible, actor),
      id,
      latest: version,
      versions: this.shapes.versions(id),
    };
  }
}
