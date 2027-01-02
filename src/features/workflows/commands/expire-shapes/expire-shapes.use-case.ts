// `expire-shapes`: an ephemeral shape expires when the top task of its tree has
// ended and no open run has or nests it. Nothing is deleted.
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { UnreadableRunError } from "../../domain/errors/unreadable-run.error.ts";
import { Shape } from "../../domain/model/shape.ts";
import type { ExpireShapesPort } from "../../ports/in/expire-shapes.port.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ExpireShapesCommand } from "./expire-shapes.command.ts";

export class ExpireShapesUseCase implements ExpireShapesPort {
  constructor(
    private readonly shapes: Pick<
      ShapeRepository,
      "list" | "ephemeralOf" | "setStatus"
    >,
    private readonly unitOfWork: UnitOfWork,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly runs: Pick<RunRepository, "openRuns" | "graphs">,
  ) {}

  execute(_command: ExpireShapesCommand): number {
    return this.unitOfWork.run(() => {
      const left = this.shapes.list({
        lifetimes: ["ephemeral"],
        statuses: ["active", "draft", "archived"],
      });
      const ended = [...new Set(left.map((s) => s.topTask))].filter(
        (id): id is string => id !== undefined && this.isOver(id),
      );
      if (ended.length === 0) return 0;
      const used = this.used();
      let expired = 0;
      for (const topTask of ended) {
        for (const shape of this.shapes.ephemeralOf(topTask)) {
          if (used.has(shape.id)) continue;
          const moved = Shape.expire(shape);
          if ("shape" in moved && moved.shape !== shape) {
            this.shapes.setStatus(shape, moved.shape.status);
            expired++;
          }
        }
      }
      return expired;
    });
  }

  private isOver(taskId: string): boolean {
    const task = this.ownerTasks.find(taskId);
    return task !== null && Task.isFinal(task.state);
  }

  /** The shapes that the open runs run, or may still nest. */
  private used(): ReadonlySet<string> {
    return new Set(
      this.runs.openRuns().flatMap(({ id, shape }) => {
        try {
          const nested = this.runs.graphs(id).at(-1)?.shapes ?? {};
          return [shape.id, ...Object.values(nested).map((s) => s.id)];
        } catch (e) {
          if (e instanceof UnreadableRunError) return [shape.id];
          throw e;
        }
      }),
    );
  }
}
