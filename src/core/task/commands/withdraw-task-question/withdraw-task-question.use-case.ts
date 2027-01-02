import { openQuietQuestion } from "../../domain/model/task-event.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { WithdrawTaskQuestionPort } from "../../ports/in/withdraw-task-question.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import type { WithdrawTaskQuestionCommand } from "./withdraw-task-question.command.ts";

/** Runs inside the caller's transaction. */
export class WithdrawTaskQuestionUseCase implements WithdrawTaskQuestionPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "eventsOfType">,
    private readonly moveTask: MoveTaskPort,
  ) {}

  execute({ taskId, seq }: WithdrawTaskQuestionCommand): boolean {
    const states = this.tasks.eventsOfType(taskId, "task.state");
    if (openQuietQuestion(states) !== seq) return false;
    return (
      this.moveTask.execute(new MoveTaskCommand(taskId, "working")) !== null
    );
  }
}
