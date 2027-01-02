import type { ShapeActor } from "../../domain/model/shape-access.ts";

export class ListShapeVersionsQuery {
  constructor(
    readonly actor: ShapeActor,
    readonly ref: string,
  ) {}
}
