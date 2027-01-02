// The stored shapes as `define-shape` sees them when the shape it makes is not
// to be stored yet: a start that is refused leaves nothing, so the run's own
// shape is stored with the run.
import type { ShapeRepository } from "../../../ports/out/shape.repository.ts";

export class DraftShapeRepository
  implements Pick<ShapeRepository, "add" | "list">
{
  constructor(private readonly shapes: Pick<ShapeRepository, "list">) {}

  list(...args: Parameters<ShapeRepository["list"]>) {
    return this.shapes.list(...args);
  }

  add(): void {}
}
