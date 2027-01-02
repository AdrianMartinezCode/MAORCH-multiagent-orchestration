import { CreateTaskCommand } from "../../../task/commands/create-task/create-task.command.ts";
import type { Task } from "../../../task/domain/model/task.ts";
import type { CreateTaskPort } from "../../../task/ports/in/create-task.port.ts";
import type { CreateFollowedTaskPort } from "../../ports/in/create-followed-task.port.ts";
import type { SubscribePort } from "../../ports/in/subscribe.port.ts";
import { SubscribeCommand } from "../subscribe/subscribe.command.ts";
import type { CreateFollowedTaskCommand } from "./create-followed-task.command.ts";

export class CreateFollowedTaskUseCase implements CreateFollowedTaskPort {
  constructor(
    private readonly createTask: CreateTaskPort,
    private readonly subscribe: SubscribePort,
  ) {}

  /** Not one transaction: the task is stored and announced before it is followed. */
  async execute({
    who,
    agent,
    input,
    workspace,
    requestedBudgetUsd,
  }: CreateFollowedTaskCommand): Promise<Task> {
    const task = await this.createTask.execute(
      new CreateTaskCommand(
        who.caller,
        agent,
        input,
        workspace,
        undefined,
        undefined,
        requestedBudgetUsd,
      ),
    );
    this.subscribe.execute(new SubscribeCommand(who, `task:${task.id}`));
    return task;
  }
}
