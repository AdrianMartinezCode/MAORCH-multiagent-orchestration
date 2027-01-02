// The use cases of a thread's end (ADR 0206), built by hand over one store and
// event bus, with those of the approvals and questions it dismisses. The task
// lifecycle module takes them, so this one is built first.

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { DismissApprovalsUseCase } from "../core/approval/commands/dismiss-approvals/dismiss-approvals.use-case.ts";
import type { ApprovalRepository } from "../core/approval/ports/out/approval.repository.ts";
import { ListOpenApprovalsUseCase } from "../core/approval/queries/list-open-approvals/list-open-approvals.use-case.ts";
import type { AgentUseCases } from "../core/engine/entity-use-cases.ts";
import { AnnounceEndedThreadsUseCase } from "../core/message/commands/announce-ended-threads/announce-ended-threads.use-case.ts";
import { CancelThreadMessagesUseCase } from "../core/message/commands/cancel-thread-messages/cancel-thread-messages.use-case.ts";
import { DismissAllStaleWaitsUseCase } from "../core/message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.use-case.ts";
import { DismissStaleWaitsUseCase } from "../core/message/commands/dismiss-stale-waits/dismiss-stale-waits.use-case.ts";
import { DismissThreadWaitsUseCase } from "../core/message/commands/dismiss-thread-waits/dismiss-thread-waits.use-case.ts";
import { EndThreadUseCase } from "../core/message/commands/end-thread/end-thread.use-case.ts";
import { FailMessageUseCase } from "../core/message/commands/fail-message/fail-message.use-case.ts";
import { PostHumanMessageUseCase } from "../core/message/commands/post-human-message/post-human-message.use-case.ts";
import { PostServerMessageUseCase } from "../core/message/commands/post-server-message/post-server-message.use-case.ts";
import { PostWebhookMessageUseCase } from "../core/message/commands/post-webhook-message/post-webhook-message.use-case.ts";
import { SendMessageUseCase } from "../core/message/commands/send-message/send-message.use-case.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { CancelThreadMessagesPort } from "../core/message/ports/in/cancel-thread-messages.port.ts";
import type { CheckThreadBusyPort } from "../core/message/ports/in/check-thread-busy.port.ts";
import type { CountQueuedMessagesPort } from "../core/message/ports/in/count-queued-messages.port.ts";
import type { DismissAllStaleWaitsPort } from "../core/message/ports/in/dismiss-all-stale-waits.port.ts";
import type { DismissStaleWaitsPort } from "../core/message/ports/in/dismiss-stale-waits.port.ts";
import type { DismissThreadWaitsPort } from "../core/message/ports/in/dismiss-thread-waits.port.ts";
import type { EndThreadPort } from "../core/message/ports/in/end-thread.port.ts";
import type { FailMessagePort } from "../core/message/ports/in/fail-message.port.ts";
import type { FindMessagePort } from "../core/message/ports/in/find-message.port.ts";
import type { GetThreadContextPort } from "../core/message/ports/in/get-thread-context.port.ts";
import type { ListThreadMessagesPort } from "../core/message/ports/in/list-thread-messages.port.ts";
import type { PostHumanMessagePort } from "../core/message/ports/in/post-human-message.port.ts";
import type { PostServerMessagePort } from "../core/message/ports/in/post-server-message.port.ts";
import type { PostWebhookMessagePort } from "../core/message/ports/in/post-webhook-message.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { ThreadReader } from "../core/message/ports/out/thread.reader.ts";
import { CheckThreadBusyUseCase } from "../core/message/queries/check-thread-busy/check-thread-busy.use-case.ts";
import { CountQueuedMessagesUseCase } from "../core/message/queries/count-queued-messages/count-queued-messages.use-case.ts";
import { FindMessageUseCase } from "../core/message/queries/find-message/find-message.use-case.ts";
import { GetThreadContextUseCase } from "../core/message/queries/get-thread-context/get-thread-context.use-case.ts";
import { ListThreadMessagesUseCase } from "../core/message/queries/list-thread-messages/list-thread-messages.use-case.ts";
import { DismissQuestionsUseCase } from "../core/question/commands/dismiss-questions/dismiss-questions.use-case.ts";
import type { QuestionRepository } from "../core/question/ports/out/question.repository.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import type { CheckThreadEndedPort } from "../core/task/ports/in/check-thread-ended.port.ts";
import type { CheckThreadVisiblePort } from "../core/task/ports/in/check-thread-visible.port.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import { CheckThreadEndedUseCase } from "../core/task/queries/check-thread-ended/check-thread-ended.use-case.ts";
import { CheckThreadVisibleUseCase } from "../core/task/queries/check-thread-visible/check-thread-visible.use-case.ts";
import type { Reads } from "./reads.module.ts";
import { type ThreadModule, threadModule } from "./thread.module.ts";

export type MessageModule = {
  checkThreadEnded: CheckThreadEndedPort;
  checkThreadVisible: CheckThreadVisiblePort;
  dismissThreadWaits: DismissThreadWaitsPort;
  endThread: EndThreadPort;
  dismissStaleWaits: DismissStaleWaitsPort;
  dismissAllStaleWaits: DismissAllStaleWaitsPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  /** What every sender asks; it runs inside the sender's transaction. */
  sendMessage: SendMessagePort;
  /** Asked inside the transaction of a task's run. */
  checkThreadBusy: CheckThreadBusyPort;
  /** What the gate is told about the thread of a message. */
  getThreadContext: GetThreadContextPort;
  findMessage: FindMessagePort;
  /** Both run inside the caller's transaction. */
  cancelThreadMessages: CancelThreadMessagesPort;
  failMessage: FailMessagePort;
};

/** A thread's messages, for what is built without the whole module. */
export function threadReadsModule(
  store: Pick<ThreadReader, "threadMessages">,
): { listThreadMessages: ListThreadMessagesPort } {
  return { listThreadMessages: new ListThreadMessagesUseCase(store) };
}

/** What the entry points ask about messages and their threads. */
export type MessageEntries = ThreadModule & {
  postHumanMessage: PostHumanMessagePort;
  postWebhookMessage: PostWebhookMessagePort;
  postServerMessage: PostServerMessagePort;
  countQueuedMessages: CountQueuedMessagesPort;
};

/** Built apart from `messageModule`, which exists before the agents do. */
export function messageEntries({
  message,
  store,
  agents,
  agentsDir,
  events,
  ids,
}: {
  message: Pick<MessageModule, "sendMessage" | "checkThreadEnded">;
  store: ConstructorParameters<typeof SqliteUnitOfWork>[0] &
    Pick<MessageQueue, "queuedCounts"> &
    Pick<ThreadReader, "threadMessages"> &
    Parameters<typeof threadModule>[0];
  agents: Pick<AgentUseCases, "resolveAddress" | "exists">;
  agentsDir: string;
  events: EventPublisher;
  ids: IdGenerator;
}): MessageEntries {
  const unitOfWork = new SqliteUnitOfWork(store);
  return {
    ...threadModule(store),
    postHumanMessage: new PostHumanMessageUseCase(
      agents.resolveAddress,
      agents.exists,
      agentsDir,
      ids,
      message.sendMessage,
      unitOfWork,
      events,
    ),
    postWebhookMessage: new PostWebhookMessageUseCase(
      agents.exists,
      ids,
      message.sendMessage,
      unitOfWork,
      events,
    ),
    postServerMessage: new PostServerMessageUseCase(
      agents.exists,
      // The store reads the threads too.
      store,
      message.checkThreadEnded,
      message.sendMessage,
      unitOfWork,
      events,
    ),
    countQueuedMessages: new CountQueuedMessagesUseCase(store),
  };
}

export function messageModule({
  store,
  reads,
  events,
  clock,
  ids,
}: {
  store: MessageQueue &
    ThreadReader &
    Transactional & {
      tasks: TaskRepository;
      approvals: ApprovalRepository;
      questions: QuestionRepository;
    };
  /** From `readsModule`, over the same store. */
  reads: Pick<Reads, "getTask" | "listPendingQuestions">;
  events: EventPublisher;
  clock: Clock;
  ids: IdGenerator;
}): MessageModule {
  const { tasks, approvals, questions } = store;
  const checkThreadEnded = new CheckThreadEndedUseCase(tasks);
  const dismissThreadWaits = new DismissThreadWaitsUseCase(
    new DismissApprovalsUseCase(approvals, clock),
    new DismissQuestionsUseCase(questions, clock),
  );
  const dismissStaleWaits = new DismissStaleWaitsUseCase(
    checkThreadEnded,
    dismissThreadWaits,
  );
  return {
    checkThreadEnded,
    checkThreadVisible: new CheckThreadVisibleUseCase(
      checkThreadEnded,
      reads.getTask,
    ),
    dismissThreadWaits,
    endThread: new EndThreadUseCase(store, dismissThreadWaits),
    dismissStaleWaits,
    dismissAllStaleWaits: new DismissAllStaleWaitsUseCase(
      new SqliteUnitOfWork(store),
      new ListOpenApprovalsUseCase(approvals),
      reads.listPendingQuestions,
      dismissStaleWaits,
    ),
    announceEndedThreads: new AnnounceEndedThreadsUseCase(events),
    sendMessage: new SendMessageUseCase(store, ids, clock),
    checkThreadBusy: new CheckThreadBusyUseCase(store),
    getThreadContext: new GetThreadContextUseCase(store),
    findMessage: new FindMessageUseCase(store),
    cancelThreadMessages: new CancelThreadMessagesUseCase(store),
    failMessage: new FailMessageUseCase(store),
  };
}
