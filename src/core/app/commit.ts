import type { Store } from "../../ports/store/store.ts";
import type { TurnRepo } from "../../ports/store/turn.ts";
import type { AgentId } from "../agent/domain/model/agent-id.ts";
import type { AuditEntry } from "../gate/domain/model/audit-entry.ts";
import type { AuditLog } from "../gate/ports/out/audit.log.ts";
import { AnnounceEndedThreadsCommand } from "../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { SendMessageCommand } from "../message/commands/send-message/send-message.command.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { SendMessagePort } from "../message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../message/ports/out/message.queue.ts";
import { AskQuestionsCommand } from "../question/commands/ask-questions/ask-questions.command.ts";
import type { NewQuestion } from "../question/domain/model/question.ts";
import type { AskQuestionsPort } from "../question/ports/in/ask-questions.port.ts";
import type { EventPublisher } from "../shared/event.publisher.ts";
import { ApplyTaskChangesCommand } from "../task/commands/apply-task-changes/apply-task-changes.command.ts";
import { SettleTaskRunCommand } from "../task/commands/settle-task-run/settle-task-run.command.ts";
import type { TaskChange } from "../task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../task/ports/in/apply-task-changes.port.ts";
import type { SettleTaskRunPort } from "../task/ports/in/settle-task-run.port.ts";
import type { ToolCall } from "../turn/domain/model/tool-call.ts";
import type { TurnMetrics } from "../turn/domain/model/turn-metrics.ts";
import type { TurnStep } from "../turn/domain/model/turn-step.ts";
import type { Outgoing } from "./act.ts";

export type TurnCommit = {
  trigger: Message;
  agent: AgentId;
  output: string;
  toolCalls: ToolCall[];
  outgoing: Outgoing[];
  /** Audit rows still to write; empty when they were written as they happened. */
  audit?: AuditEntry[];
  /** Model calls and tool calls, stored with the turn (ADR 0045). */
  steps?: TurnStep[];
  /** What the turn used (ADR 0053). */
  metrics?: TurnMetrics;
  /** Of `metrics.costUsd`, what failed runs already charged to the task (ADR 0192). */
  chargedUsd?: number;
  /** Questions to the human the turn asked (ADR 0055). */
  questions?: NewQuestion[];
  /** Task changes the turn asked for (ADR 0065). */
  taskOps?: TaskChange[];
};

/** What a turn's commit writes to. */
export type CommitStore = Pick<MessageQueue, "complete"> &
  AuditLog &
  TurnRepo &
  Store;

/** What a turn's commit asks of the message, task and question entities, inside its transaction. */
export type CommitTasks = {
  sendMessage: SendMessagePort;
  askQuestions: AskQuestionsPort;
  applyTaskChanges: ApplyTaskChangesPort;
  settleTaskRun: SettleTaskRunPort;
  /** Announces the threads the two above ended, after the commit. */
  announceEndedThreads: AnnounceEndedThreadsPort;
};

/**
 * Ends a turn in one transaction (ADR 0014): audit rows, outgoing messages, the
 * turn record and `complete` commit or roll back together. `message_queued` is
 * emitted only after the commit, so a rolled-back message is never announced.
 */
export function commitTurn(
  store: CommitStore,
  turn: TurnCommit,
  tasks: CommitTasks,
  events?: EventPublisher,
): Message[] {
  const queued = store.transaction(() => {
    for (const entry of turn.audit ?? []) store.audit(entry);
    // Every message a turn sends was caused by the message it delivered (ADR 0043).
    const sent = turn.outgoing.map((msg) =>
      tasks.sendMessage.execute(
        new SendMessageCommand({ ...msg, cause: turn.trigger.id }),
      ),
    );
    const asked = tasks.askQuestions.execute(
      new AskQuestionsCommand(turn.questions ?? []),
    );
    store.steps.save(turn.trigger.id, turn.steps ?? []);
    store.saveTurn({
      messageId: turn.trigger.id,
      agent: turn.agent,
      outputText: turn.output,
      toolCalls: turn.toolCalls,
      ...(turn.metrics && { metrics: turn.metrics }),
    });
    store.complete(turn.trigger.id);
    // After complete: a task op that ends this thread must not cancel the
    // message this turn delivered.
    const applied = tasks.applyTaskChanges.execute(
      new ApplyTaskChangesCommand(turn.taskOps ?? []),
    );
    // And the task settles only once its thread is idle.
    const settled = tasks.settleTaskRun.execute(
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
    events?.publish({ type: "question_asked", question });
  }
  tasks.announceEndedThreads.execute(
    new AnnounceEndedThreadsCommand(queued.cancelled),
  );
  for (const message of queued.sent) {
    events?.publish({ type: "message_queued", message });
  }
  return queued.sent;
}
