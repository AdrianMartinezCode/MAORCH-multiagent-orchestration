import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { TaskChangeResult } from "../../domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../../ports/in/apply-task-changes.port.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ApplyTaskChangesCommand } from "./apply-task-changes.command.ts";

export class ApplyTaskChangesUseCase implements ApplyTaskChangesPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly queue: Pick<MessageQueue, "enqueue" | "cancelThread">,
    readonly approvals: ApprovalStore,
    readonly questions: QuestionStore,
    readonly cancelSubtasks: CancelSubtasksPort,
    readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute(_: ApplyTaskChangesCommand): TaskChangeResult {
    throw new Error("not implemented");
  }
}
