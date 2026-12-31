// The use cases of a thread's end (ADR 0206), built by hand over one store and
// event bus, with those of the approvals and questions it dismisses. The task
// lifecycle module takes them, so this one is built first.

import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { DismissApprovalsUseCase } from "../core/approval/commands/dismiss-approvals/dismiss-approvals.use-case.ts";
import { ListOpenApprovalsUseCase } from "../core/approval/queries/list-open-approvals/list-open-approvals.use-case.ts";
import { AnnounceEndedThreadsUseCase } from "../core/message/commands/announce-ended-threads/announce-ended-threads.use-case.ts";
import { DismissAllStaleWaitsUseCase } from "../core/message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.use-case.ts";
import { DismissStaleWaitsUseCase } from "../core/message/commands/dismiss-stale-waits/dismiss-stale-waits.use-case.ts";
import { DismissThreadWaitsUseCase } from "../core/message/commands/dismiss-thread-waits/dismiss-thread-waits.use-case.ts";
import { EndThreadUseCase } from "../core/message/commands/end-thread/end-thread.use-case.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { DismissAllStaleWaitsPort } from "../core/message/ports/in/dismiss-all-stale-waits.port.ts";
import type { DismissStaleWaitsPort } from "../core/message/ports/in/dismiss-stale-waits.port.ts";
import type { DismissThreadWaitsPort } from "../core/message/ports/in/dismiss-thread-waits.port.ts";
import type { EndThreadPort } from "../core/message/ports/in/end-thread.port.ts";
import { DismissQuestionsUseCase } from "../core/question/commands/dismiss-questions/dismiss-questions.use-case.ts";
import { ListPendingQuestionsUseCase } from "../core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import type { CheckThreadEndedPort } from "../core/task/ports/in/check-thread-ended.port.ts";
import type { CheckThreadVisiblePort } from "../core/task/ports/in/check-thread-visible.port.ts";
import { CheckThreadEndedUseCase } from "../core/task/queries/check-thread-ended/check-thread-ended.use-case.ts";
import { CheckThreadVisibleUseCase } from "../core/task/queries/check-thread-visible/check-thread-visible.use-case.ts";
import { GetTaskUseCase } from "../core/task/queries/get-task/get-task.use-case.ts";
import type { Clock } from "../ports/clock.ts";
import type { EventPublisher } from "../ports/events.ts";
import type { Store } from "../ports/store/store.ts";

export type MessageModule = {
  checkThreadEnded: CheckThreadEndedPort;
  checkThreadVisible: CheckThreadVisiblePort;
  dismissThreadWaits: DismissThreadWaitsPort;
  endThread: EndThreadPort;
  dismissStaleWaits: DismissStaleWaitsPort;
  dismissAllStaleWaits: DismissAllStaleWaitsPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
};

export function messageModule({
  store,
  events,
  clock,
}: {
  store: Store;
  events: EventPublisher;
  clock: Clock;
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
      new GetTaskUseCase(tasks),
    ),
    dismissThreadWaits,
    endThread: new EndThreadUseCase(store, dismissThreadWaits),
    dismissStaleWaits,
    dismissAllStaleWaits: new DismissAllStaleWaitsUseCase(
      new SqliteUnitOfWork(store),
      new ListOpenApprovalsUseCase(approvals),
      new ListPendingQuestionsUseCase(questions),
      dismissStaleWaits,
    ),
    announceEndedThreads: new AnnounceEndedThreadsUseCase(events),
  };
}
