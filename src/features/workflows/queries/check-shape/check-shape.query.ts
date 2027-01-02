import type { Shape } from "../../domain/model/shape.ts";
import type { ShapeActor } from "../../domain/model/shape-access.ts";

export class CheckShapeQuery {
  constructor(
    readonly actor: ShapeActor,
    /** The shape as the write would store it. */
    readonly candidate: Shape,
    readonly workspace?: string,
  ) {}
}
