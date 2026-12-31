import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../domain/model/task.ts";
import type { ChargeTaskPort } from "../../ports/in/charge-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ChargeTaskCommand } from "./charge-task.command.ts";

/**
 * Adds what a run cost to the thread's task and every task above it (ADR 0067),
 * also for a run that did not commit (ADR 0192). Nothing outside a task.
 */
export class ChargeTaskUseCase implements ChargeTaskPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "chain" | "addCost">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ thread, costUsd }: ChargeTaskCommand): void {
    const id = Task.idOf(thread);
    if (!id || !costUsd) return;
    this.unitOfWork.run(() => {
      for (const t of this.tasks.chain(id)) this.tasks.addCost(t.id, costUsd);
    });
  }
}
