import type { ShapeActor } from "../../domain/model/shape-access.ts";

export class GetShapeQuery {
  constructor(
    readonly actor: ShapeActor,
    readonly ref: string,
    /** The latest when left out. */
    readonly version?: number,
  ) {}
}
