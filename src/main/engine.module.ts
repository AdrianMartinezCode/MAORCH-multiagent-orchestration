// The engine's use cases, built by hand (ADR 0206).

import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { SettleApprovalPort } from "../core/approval/ports/in/settle-approval.port.ts";
import type { CancelThreadPort } from "../core/engine/cancel-thread/cancel-thread.port.ts";
import { CancelThreadUseCase } from "../core/engine/cancel-thread/cancel-thread.use-case.ts";
import type { CommitTurnPort } from "../core/engine/commit-turn/commit-turn.port.ts";
import { CommitTurnUseCase } from "../core/engine/commit-turn/commit-turn.use-case.ts";
import type { DecideToolUsePort } from "../core/engine/decide-tool-use/decide-tool-use.port.ts";
import { DecideToolUseUseCase } from "../core/engine/decide-tool-use/decide-tool-use.use-case.ts";
import type { ReleaseTurnPort } from "../core/engine/release-turn/release-turn.port.ts";
import { ReleaseTurnUseCase } from "../core/engine/release-turn/release-turn.use-case.ts";
import type { RunToolCallPort } from "../core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../core/engine/run-tool-call/run-tool-call.use-case.ts";
import type { RunningTurnRegistry } from "../core/engine/running-turn.registry.ts";
import type { StopTaskPort } from "../core/engine/stop-task/stop-task.port.ts";
import { StopTaskUseCase } from "../core/engine/stop-task/stop-task.use-case.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../core/message/ports/in/end-thread.port.ts";
import type { GetThreadContextPort } from "../core/message/ports/in/get-thread-context.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { AskQuestionsPort } from "../core/question/ports/in/ask-questions.port.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { ApplyTaskChangesPort } from "../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelThreadTaskPort } from "../core/task/ports/in/cancel-thread-task.port.ts";
import type { SettleTaskRunPort } from "../core/task/ports/in/settle-task-run.port.ts";
import type {
  Repositories,
  Store,
  Transactional,
} from "../ports/store/store.ts";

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

export type CancellingModuleDeps = {
  store: Transactional & Pick<Repositories, "tasks">;
  endThread: EndThreadPort;
  cancelThreadTask: CancelThreadTaskPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  /** The turns this process runs; none in the CLI. */
  cancels?: RunningTurnRegistry | undefined;
};

export type CancellingModule = {
  cancelThread: CancelThreadPort;
  stopTask: StopTaskPort;
};

/** What a runner asks of the engine while a turn runs. */
export function toolCallModule(d: RunToolCallDeps): {
  runToolCall: RunToolCallPort;
} {
  return { runToolCall: new RunToolCallUseCase(d) };
}

export type DecideToolUseModuleDeps = {
  store: AuditLog;
  gate: ActionPolicy;
  approvals: { settle: SettleApprovalPort };
  tasks: { getThreadContext: GetThreadContextPort };
  events?: EventPublisher | undefined;
};

/** What the PreToolUse hooks ask: over HTTP and in the SDK runner. */
export function decideToolUseModule(d: DecideToolUseModuleDeps): {
  decideToolUse: DecideToolUsePort;
} {
  return {
    decideToolUse: new DecideToolUseUseCase(
      d.store,
      d.gate,
      d.approvals.settle,
      d.tasks.getThreadContext,
      d.events,
    ),
  };
}

/** Cancelling apart: the CLI has it and lacks what a commit needs. */
export function cancellingModule(d: CancellingModuleDeps): CancellingModule {
  const cancelThread = new CancelThreadUseCase(
    new SqliteUnitOfWork(d.store),
    d.endThread,
    d.cancelThreadTask,
    d.announceEndedThreads,
    d.cancels,
  );
  return {
    cancelThread,
    stopTask: new StopTaskUseCase(d.store.tasks, cancelThread),
  };
}

export function engineModule(d: EngineModuleDeps): EngineModule {
  return {
    releaseTurn: new ReleaseTurnUseCase(new SqliteUnitOfWork(d.store), d.store),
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
