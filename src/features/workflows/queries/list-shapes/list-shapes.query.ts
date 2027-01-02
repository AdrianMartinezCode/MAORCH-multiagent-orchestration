import type { ShapeStatus } from "../../domain/model/shape.ts";
import type { ShapeActor } from "../../domain/model/shape-access.ts";

export class ListShapesQuery {
  constructor(
    readonly actor: ShapeActor,
    readonly statuses: readonly ShapeStatus[] = ["active"],
  ) {}
}
