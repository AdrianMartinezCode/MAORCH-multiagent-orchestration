// Tells whoever started a run how it ended, once: the wait goes in the
// transaction that queues the message, so a task is held exactly until it has
// something to read (ADR 0198). A thread that is no task's, such as a
// schedule's, gets the message for the agent that started the run.
import { SendMessageCommand } from "../../../../core/message/commands/send-message/send-message.command.ts";
import type { SendMessagePort } from "../../../../core/message/ports/in/send-message.port.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { TellRunStarterPort } from "../../ports/in/tell-run-starter.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { TellRunStarterCommand } from "./tell-run-starter.command.ts";

export class TellRunStarterUseCase implements TellRunStarterPort {
  constructor(
    private readonly evalRuns: Pick<EvalRunRepository, "takeWait">,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  execute({ runId, message }: TellRunStarterCommand): void {
    const queued = this.unitOfWork.run(() => {
      const wait = this.evalRuns.takeWait(runId);
      if (!wait) return [];
      const from = `evals:${runId}`;
      const taskId = Task.idOf(wait.thread);
      if (taskId) {
        return this.applyTaskChanges.execute(
          new ApplyTaskChangesCommand([
            { op: "reply", taskId, from, message },
          ]),
        ).queued;
      }
      const { thread, agent: to } = wait;
      return [
        this.sendMessage.execute(
          new SendMessageCommand({
            thread,
            from,
            to,
            kind: "reply",
            body: message,
            hops: 0,
          }),
        ),
      ];
    });
    for (const m of queued) {
      this.events.publish({ type: "message_queued", message: m });
    }
  }
}
