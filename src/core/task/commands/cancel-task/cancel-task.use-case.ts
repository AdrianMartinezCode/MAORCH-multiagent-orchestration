import { AuthorizeActionCommand } from "../../../gate/commands/authorize-action/authorize-action.command.ts";
import type { Action } from "../../../gate/domain/model/action.ts";
import type { AuthorizeActionPort } from "../../../gate/ports/in/authorize-action.port.ts";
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

  async execute({ caller, taskId }: CancelTaskCommand): Promise<Task> {
    const action: Action = { kind: "cancel_task", taskId };
    this.checkTaskAction.execute(new CheckTaskActionQuery(action, caller));
    // Its own task or one below it; the gate decides on another's (ADR 0090).
    const relation = taskRelation(this.tasks.chain(taskId), caller) ?? "other";
    await this.authorizeAction.execute(
      new AuthorizeActionCommand(caller, action, { relation }),
    );
    // Again: the authorization awaits, and the task may have ended.
    this.checkTaskAction.execute(new CheckTaskActionQuery(action, caller));
    this.changeTasks.execute(
      new ChangeTasksCommand([{ op: "cancel", taskId, by: caller }]),
    );
    return this.tasks.get(taskId) as Task;
  }
}
