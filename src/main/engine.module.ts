// The engine's use cases, built by hand (ADR 0206).

import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CommitTurnPort } from "../core/engine/commit-turn/commit-turn.port.ts";
import type { ReleaseTurnPort } from "../core/engine/release-turn/release-turn.port.ts";
import { ReleaseTurnUseCase } from "../core/engine/release-turn/release-turn.use-case.ts";
import { CommitTurnUseCase } from "../core/engine/commit-turn/commit-turn.use-case.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { AskQuestionsPort } from "../core/question/ports/in/ask-questions.port.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { ApplyTaskChangesPort } from "../core/task/ports/in/apply-task-changes.port.ts";
import type { SettleTaskRunPort } from "../core/task/ports/in/settle-task-run.port.ts";
import type { Store } from "../ports/store/store.ts";

export type EngineModuleDeps = {
  store: Store & AuditLog & Pick<MessageQueue, "complete" | "get" | "release">;
  events?: EventPublisher | undefined;
  sendMessage: SendMessagePort;
  askQuestions: AskQuestionsPort;
  applyTaskChanges: ApplyTaskChangesPort;
  settleTaskRun: SettleTaskRunPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
};

/** What a runner asks of the engine to end a turn. */
export type EngineModule = {
  commitTurn: CommitTurnPort;
  releaseTurn: ReleaseTurnPort;
};

export function engineModule(d: EngineModuleDeps): EngineModule {
  return {
    releaseTurn: new ReleaseTurnUseCase(d.store),
    commitTurn: new CommitTurnUseCase(
      new SqliteUnitOfWork(d.store),
      d.store,
      d.store.turns,
      d.store,
      d.sendMessage,
      d.askQuestions,
      d.applyTaskChanges,
      d.settleTaskRun,
      d.announceEndedThreads,
      d.events,
    ),
  };
}
