import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CancelSubtasksCommand } from "./cancel-subtasks.command.ts";

export class CancelSubtasksUseCase implements CancelSubtasksPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly queue: Pick<MessageQueue, "cancelThread">,
    readonly approvals: ApprovalStore,
    readonly questions: QuestionStore,
  ) {}

  execute(_: CancelSubtasksCommand): CancelledThread[] {
    throw new Error("not implemented");
  }
}
