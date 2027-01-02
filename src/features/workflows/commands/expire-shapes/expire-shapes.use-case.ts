// `expire-shapes`: expires the ephemeral shapes of a tree whose top task ended.
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { Shape } from "../../domain/model/shape.ts";
import type { ExpireShapesPort } from "../../ports/in/expire-shapes.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ExpireShapesCommand } from "./expire-shapes.command.ts";

export class ExpireShapesUseCase implements ExpireShapesPort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "ephemeralOf" | "setStatus">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ topTask }: ExpireShapesCommand): number {
    return this.unitOfWork.run(() => {
      let expired = 0;
      for (const shape of this.shapes.ephemeralOf(topTask)) {
        const moved = Shape.expire(shape);
        if ("shape" in moved && moved.shape !== shape) {
          this.shapes.setStatus(shape, moved.shape.status);
          expired++;
        }
      }
      return expired;
    });
  }
}
