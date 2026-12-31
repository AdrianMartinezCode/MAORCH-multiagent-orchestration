import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { Envelope } from "../../../domain/types.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { FailTaskCommand } from "./fail-task.command.ts";

export class FailTaskUseCase implements FailTaskPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly queue: Pick<MessageQueue, "cancelThread">,
    readonly approvals: ApprovalStore,
    readonly questions: QuestionStore,
    readonly cancelSubtasks: CancelSubtasksPort,
    readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute(_: FailTaskCommand): {
    notice: Envelope | null;
    ended: CancelledThread[];
  } {
    throw new Error("not implemented");
  }
}
