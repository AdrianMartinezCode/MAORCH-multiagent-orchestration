import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import type {
  FinishNodeAnswer,
  FinishNodePort,
} from "../../ports/in/finish-node.port.ts";
import type { NodeTaskGateway } from "../../ports/out/node-task.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { FinishNodeCommand } from "./finish-node.command.ts";

export class FinishNodeUseCase implements FinishNodePort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      "attemptOfTask" | "get" | "changeAttempt"
    >,
    private readonly nodeTasks: Pick<NodeTaskGateway, "state">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(_command: FinishNodeCommand): FinishNodeAnswer {
    throw new Error("not built");
  }
}
