import { AuthorizeActionCommand } from "../../../gate/commands/authorize-action/authorize-action.command.ts";
import type { Action } from "../../../gate/domain/model/action.ts";
import type { AuthorizeActionPort } from "../../../gate/ports/in/authorize-action.port.ts";
import { TaskQuestionClosedError } from "../../domain/errors/task-question-closed.error.ts";
import type { Task } from "../../domain/model/task.ts";
import { stillAsks } from "../../domain/model/task-event.ts";
import { replyVia, taskRelation } from "../../domain/model/task-relation.ts";
import type { ChangeTasksPort } from "../../ports/in/change-tasks.port.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { ReplyTaskPort } from "../../ports/in/reply-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { CheckTaskActionQuery } from "../../queries/check-task-action/check-task-action.query.ts";
import { ChangeTasksCommand } from "../change-tasks/change-tasks.command.ts";
import type { ReplyTaskCommand } from "./reply-task.command.ts";

export class ReplyTaskUseCase implements ReplyTaskPort {
  constructor(
    private readonly checkTaskAction: CheckTaskActionPort,
    private readonly authorizeAction: AuthorizeActionPort,
    private readonly changeTasks: ChangeTasksPort,
    private readonly tasks: Pick<TaskRepository, "get" | "events" | "chain">,
  ) {}

  async execute({
    caller,
    taskId,
    message,
    asked,
  }: ReplyTaskCommand): Promise<Task> {
    const action: Action = { kind: "reply_task", taskId, message };
    this.checkAsked(taskId, asked);
    this.checkTaskAction.execute(new CheckTaskActionQuery(action, caller));
    // Its own task or one below it; the gate decides on another's (ADR 0114).
    const relation = taskRelation(this.tasks.chain(taskId), caller) ?? "other";
    await this.authorizeAction.execute(
      new AuthorizeActionCommand(caller, action, { relation }),
    );
    // Again: the authorization awaits, and the question may have closed or the
    // task ended.
    this.checkAsked(taskId, asked);
    this.checkTaskAction.execute(new CheckTaskActionQuery(action, caller));
    const via = replyVia(this.tasks.chain(taskId), caller);
    this.changeTasks.execute(
      new ChangeTasksCommand([
        { op: "reply", taskId, from: caller, message, ...(via && { via }) },
      ]),
    );
    return this.tasks.get(taskId) as Task;
  }

  /** Refuses an answer to a question the task no longer asks. */
  private checkAsked(taskId: string, asked?: number): void {
    if (asked === undefined || !this.tasks.get(taskId)) return;
    if (!stillAsks(this.tasks.events(taskId, 0, 100_000), asked)) {
      throw new TaskQuestionClosedError(taskId);
    }
  }
}
