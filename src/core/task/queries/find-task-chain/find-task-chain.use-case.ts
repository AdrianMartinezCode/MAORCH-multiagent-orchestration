import type { Task } from "../../domain/model/task.ts";
import type { FindTaskChainPort } from "../../ports/in/find-task-chain.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { FindTaskChainQuery } from "./find-task-chain.query.ts";

export class FindTaskChainUseCase implements FindTaskChainPort {
  constructor(private readonly tasks: Pick<TaskRepository, "chain">) {}

  execute({ id }: FindTaskChainQuery): Task[] {
    return this.tasks.chain(id);
  }
}
