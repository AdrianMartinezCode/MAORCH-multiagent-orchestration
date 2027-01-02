import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import type { AdvanceRunPort } from "../../ports/in/advance-run.port.ts";
import type { NodeTaskGateway } from "../../ports/out/node-task.gateway.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { OwnerThreadGateway } from "../../ports/out/owner-thread.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { AdvanceRunCommand } from "./advance-run.command.ts";

export class AdvanceRunUseCase implements AdvanceRunPort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      "get" | "save" | "attempts" | "addAttempt" | "changeAttempt" | "ofOwnerTask"
    >,
    private readonly shapes: Pick<ShapeRepository, "get">,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly nodeTasks: NodeTaskGateway,
    private readonly ownerThreads: OwnerThreadGateway,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  async execute(_command: AdvanceRunCommand): Promise<void> {
    throw new Error("not built");
  }
}
