import type { Action } from "../../../domain/types.ts";
import { AuthorizeActionCommand } from "../../../gate/commands/authorize-action/authorize-action.command.ts";
import type { AuthorizeActionPort } from "../../../gate/ports/in/authorize-action.port.ts";
import { InvalidTaskError } from "../../domain/errors/invalid-task.error.ts";
import { TaskQuestionClosedError } from "../../domain/errors/task-question-closed.error.ts";
import type { Task } from "../../domain/model/task.ts";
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
    origin,
    asked,
  }: ReplyTaskCommand): Promise<Task> {
    const action: Action = { kind: "reply_task", taskId, message };
    this.checkAsked(taskId, asked);
    const wrong = this.checkTaskAction.execute(
      new CheckTaskActionQuery(action, caller),
    );
    if (wrong) throw new InvalidTaskError(wrong);
    // Its own task or one below it; the gate decides on another's (ADR 0114).
    const relation = taskRelation(this.tasks.chain(taskId), caller) ?? "other";
    await this.authorizeAction.execute(
      new AuthorizeActionCommand(caller, action, origin, { relation }),
    );
    // Again: the authorization awaits, and the question may have closed.
    this.checkAsked(taskId, asked);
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
    const last = this.tasks
      .events(taskId, 0, 100_000)
      .findLast((e) => e.type === "task.state");
    if (last?.seq !== asked || last.data.state !== "input-required") {
      throw new TaskQuestionClosedError(taskId);
    }
  }
}
