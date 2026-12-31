import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
import type { ThreadQueries } from "../../../../ports/store/thread.ts";
import type { Envelope } from "../../../domain/types.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";
import type { ChargeTaskPort } from "../../ports/in/charge-task.port.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { SettleTaskRunPort } from "../../ports/in/settle-task-run.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { TaskHoldReader } from "../../ports/out/task-hold.reader.ts";
import type { SettleTaskRunCommand } from "./settle-task-run.command.ts";

export class SettleTaskRunUseCase implements SettleTaskRunPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly threads: Pick<ThreadQueries, "threadMessages">,
    readonly approvals: ApprovalStore,
    readonly questions: QuestionStore,
    readonly holds: TaskHoldReader,
    readonly chargeTask: ChargeTaskPort,
    readonly failTask: FailTaskPort,
    readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute(_: SettleTaskRunCommand): {
    notice: Envelope | null;
    ended: CancelledThread[];
  } {
    throw new Error("not implemented");
  }
}
