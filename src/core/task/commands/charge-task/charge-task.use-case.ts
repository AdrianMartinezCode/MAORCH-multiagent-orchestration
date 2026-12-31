import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { ChargeTaskPort } from "../../ports/in/charge-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ChargeTaskCommand } from "./charge-task.command.ts";

export class ChargeTaskUseCase implements ChargeTaskPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly unitOfWork: UnitOfWork,
  ) {}

  execute(_: ChargeTaskCommand): void {
    throw new Error("not implemented");
  }
}
