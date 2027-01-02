// `list-shapes`: what an actor may see, without graphs.
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import type { ShapeSummary } from "../../domain/model/shape.ts";
import { seeProblem } from "../../domain/model/shape-access.ts";
import { shapeRef } from "../../domain/model/shape-name.ts";
import type { ShapeListing } from "../../domain/model/shape-request.ts";
import type { ListShapesPort } from "../../ports/in/list-shapes.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ListShapesQuery } from "./list-shapes.query.ts";

export class ListShapesUseCase implements ListShapesPort {
  constructor(private readonly shapes: Pick<ShapeRepository, "get" | "list">) {}

  execute({ actor, statuses }: ListShapesQuery): readonly ShapeListing[] {
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    const project = actor.kind === "agent" ? actor.project : null;
    return visible
      .filter((s) => statuses.includes(s.status))
      .map((s) => this.listing(s, shapeRef(s, visible, project)));
  }

  private listing(shape: ShapeSummary, ref: string): ShapeListing {
    const parameters = this.parametersOf(shape.id);
    return {
      ref,
      id: shape.id,
      name: shape.name,
      scope: shape.scope,
      version: shape.version,
      title: shape.title,
      description: shape.description,
      whenToUse: shape.whenToUse,
      notFor: shape.notFor,
      lifetime: shape.lifetime,
      status: shape.status,
      origin: shape.origin,
      ...(parameters ? { parameters } : {}),
    };
  }

  private parametersOf(id: string): readonly string[] | undefined {
    try {
      const held = this.shapes.get(id);
      return held
        ? (held.graph.parameters ?? []).map((p) => p.name)
        : undefined;
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return undefined;
    }
  }
}
