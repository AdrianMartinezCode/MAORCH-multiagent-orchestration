import type { AuditLog } from "../../gate/ports/out/audit.log.ts";
import { AnnounceEndedThreadsCommand } from "../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { SendMessageCommand } from "../../message/commands/send-message/send-message.command.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { AnnounceEndedThreadsPort } from "../../message/ports/in/announce-ended-threads.port.ts";
import type { SendMessagePort } from "../../message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import { AskQuestionsCommand } from "../../question/commands/ask-questions/ask-questions.command.ts";
import type { AskQuestionsPort } from "../../question/ports/in/ask-questions.port.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../task/commands/apply-task-changes/apply-task-changes.command.ts";
import { SettleTaskRunCommand } from "../../task/commands/settle-task-run/settle-task-run.command.ts";
import type { ApplyTaskChangesPort } from "../../task/ports/in/apply-task-changes.port.ts";
import type { SettleTaskRunPort } from "../../task/ports/in/settle-task-run.port.ts";
import type { TurnRepository } from "../../turn/ports/out/turn.repository.ts";
import type { CommitTurnCommand } from "./commit-turn.command.ts";
import type { CommitTurnPort } from "./commit-turn.port.ts";

/**
 * Ends a turn in one transaction (ADR 0014): audit rows, outgoing messages, the
 * turn record and `complete` commit or roll back together. `message_queued` is
 * published only after the commit, so a rolled-back message is never announced.
 */
export class CommitTurnUseCase implements CommitTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: Pick<AuditLog, "audit">,
    private readonly turns: Pick<TurnRepository, "save">,
    private readonly queue: Pick<MessageQueue, "complete">,
    private readonly sendMessage: SendMessagePort,
    private readonly askQuestions: AskQuestionsPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly settleTaskRun: SettleTaskRunPort,
    /** Announces the threads the two above ended, after the commit. */
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly events?: Pick<EventPublisher, "publish">,
  ) {}

  execute({ turn }: CommitTurnCommand): Message[] {
    const queued = this.unitOfWork.run(() => {
      for (const entry of turn.audit ?? []) this.audit.audit(entry);
      // Every message a turn sends was caused by the message it delivered (ADR 0043).
      const sent = turn.outgoing.map((msg) =>
        this.sendMessage.execute(
          new SendMessageCommand({ ...msg, cause: turn.trigger.id }),
        ),
      );
      const asked = this.askQuestions.execute(
        new AskQuestionsCommand(turn.questions ?? []),
      );
      this.turns.save(
        {
          messageId: turn.trigger.id,
          agent: turn.agent,
          outputText: turn.output,
          toolCalls: turn.toolCalls,
          ...(turn.metrics && { metrics: turn.metrics }),
        },
        turn.steps ?? [],
      );
      this.queue.complete(turn.trigger.id);
      // After complete: a task op that ends this thread must not cancel the
      // message this turn delivered.
      const applied = this.applyTaskChanges.execute(
        new ApplyTaskChangesCommand(turn.taskOps ?? []),
      );
      // And the task settles only once its thread is idle.
      const settled = this.settleTaskRun.execute(
        new SettleTaskRunCommand(
          turn.trigger,
          turn.agent,
          turn.output,
          Math.max(0, (turn.metrics?.costUsd ?? 0) - (turn.chargedUsd ?? 0)),
        ),
      );
      return {
        sent: [
          ...sent,
          ...applied.queued,
          ...(settled.notice ? [settled.notice] : []),
        ],
        asked,
        cancelled: [...applied.cancelled, ...settled.ended],
      };
    });
    // Asked before cancelled: a question the same commit dismissed must not come back.
    for (const question of queued.asked) {
      this.events?.publish({ type: "question_asked", question });
    }
    this.announceEndedThreads.execute(
      new AnnounceEndedThreadsCommand(queued.cancelled),
    );
    for (const message of queued.sent) {
      this.events?.publish({ type: "message_queued", message });
    }
    return queued.sent;
  }
}
