// `get-shape`: one shape by reference, any version, with its graph.
import { ShapeNotFoundError } from "../../domain/errors/shape-not-found.error.ts";
import { seeProblem } from "../../domain/model/shape-access.ts";
import { findShape, shapeRef } from "../../domain/model/shape-name.ts";
import type { ShapeDetail } from "../../domain/model/shape-request.ts";
import type { GetShapePort } from "../../ports/in/get-shape.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import type { GetShapeQuery } from "./get-shape.query.ts";

export class GetShapeUseCase implements GetShapePort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "get" | "list">,
    private readonly json: ShapeJsonGateway,
  ) {}

  execute({ actor, ref, version }: GetShapeQuery): ShapeDetail {
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    const project = actor.kind === "agent" ? actor.project : null;
    const found = findShape(ref, visible, project);
    if ("problem" in found) throw new ShapeNotFoundError(found.problem);
    const held = this.shapes.get(found.shape.id, version);
    if (!held) {
      throw new ShapeNotFoundError(
        `\`${ref}\` has no version ${version}; its latest is ${found.shape.version}.`,
      );
    }
    const { graph, ...shape } = held;
    return {
      ref: shapeRef(found.shape, visible, project),
      shape,
      graph: this.json.write(graph),
    };
  }
}
