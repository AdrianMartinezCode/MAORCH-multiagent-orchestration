import type { Action } from "../../../domain/types.ts";
import { AuthorizeActionCommand } from "../../../gate/commands/authorize-action/authorize-action.command.ts";
import type { AuthorizeActionPort } from "../../../gate/ports/in/authorize-action.port.ts";
import { InvalidTaskError } from "../../domain/errors/invalid-task.error.ts";
import type { Task } from "../../domain/model/task.ts";
import { taskRelation } from "../../domain/model/task-relation.ts";
import type { CancelTaskPort } from "../../ports/in/cancel-task.port.ts";
import type { ChangeTasksPort } from "../../ports/in/change-tasks.port.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { CheckTaskActionQuery } from "../../queries/check-task-action/check-task-action.query.ts";
import { ChangeTasksCommand } from "../change-tasks/change-tasks.command.ts";
import type { CancelTaskCommand } from "./cancel-task.command.ts";

export class CancelTaskUseCase implements CancelTaskPort {
  constructor(
    private readonly checkTaskAction: CheckTaskActionPort,
    private readonly authorizeAction: AuthorizeActionPort,
    private readonly changeTasks: ChangeTasksPort,
    private readonly tasks: Pick<TaskRepository, "get" | "chain">,
  ) {}

  async execute({ caller, taskId, origin }: CancelTaskCommand): Promise<Task> {
    const action: Action = { kind: "cancel_task", taskId };
    const wrong = this.checkTaskAction.execute(
      new CheckTaskActionQuery(action, caller),
    );
    if (wrong) throw new InvalidTaskError(wrong);
    // Its own task or one below it; the gate decides on another's (ADR 0090).
    const relation = taskRelation(this.tasks.chain(taskId), caller) ?? "other";
    await this.authorizeAction.execute(
      new AuthorizeActionCommand(caller, action, origin, { relation }),
    );
    this.changeTasks.execute(
      new ChangeTasksCommand([{ op: "cancel", taskId, by: caller }]),
    );
    return this.tasks.get(taskId) as Task;
  }
}
