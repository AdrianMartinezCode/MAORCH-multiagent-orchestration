// The engine's use cases, built by hand (ADR 0206).

import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CapabilityGateway } from "../core/agent/ports/out/capability.gateway.ts";
import type { SettleApprovalPort } from "../core/approval/ports/in/settle-approval.port.ts";
import type { CancelThreadPort } from "../core/engine/cancel-thread/cancel-thread.port.ts";
import { CancelThreadUseCase } from "../core/engine/cancel-thread/cancel-thread.use-case.ts";
import type { CommitTurnPort } from "../core/engine/commit-turn/commit-turn.port.ts";
import { CommitTurnUseCase } from "../core/engine/commit-turn/commit-turn.use-case.ts";
import type { DecideToolUsePort } from "../core/engine/decide-tool-use/decide-tool-use.port.ts";
import { DecideToolUseUseCase } from "../core/engine/decide-tool-use/decide-tool-use.use-case.ts";
import { DenyTurnUseCase } from "../core/engine/deny-turn/deny-turn.use-case.ts";
import {
  type DispatcherDeps,
  DispatcherProcess,
} from "../core/engine/dispatcher.process.ts";
import type { ReleaseTurnPort } from "../core/engine/release-turn/release-turn.port.ts";
import { ReleaseTurnUseCase } from "../core/engine/release-turn/release-turn.use-case.ts";
import type { RunToolCallPort } from "../core/engine/run-tool-call/run-tool-call.port.ts";
import {
  type RunToolCallDeps,
  RunToolCallUseCase,
} from "../core/engine/run-tool-call/run-tool-call.use-case.ts";
import { CodeRunner } from "../core/engine/runners/code.runner.ts";
import { NativeRunner } from "../core/engine/runners/native.runner.ts";
import type { RunningTurnRegistry } from "../core/engine/running-turn.registry.ts";
import { SettleStalledTurnUseCase } from "../core/engine/settle-stalled-turn/settle-stalled-turn.use-case.ts";
import { StartTurnUseCase } from "../core/engine/start-turn/start-turn.use-case.ts";
import type { StopTaskPort } from "../core/engine/stop-task/stop-task.port.ts";
import { StopTaskUseCase } from "../core/engine/stop-task/stop-task.use-case.ts";
import { UnclaimTurnUseCase } from "../core/engine/unclaim-turn/unclaim-turn.use-case.ts";
import {
  type WatchdogDeps,
  WatchdogProcess,
} from "../core/engine/watchdog.process.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../core/message/ports/in/end-thread.port.ts";
import type { GetThreadContextPort } from "../core/message/ports/in/get-thread-context.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { ModelGatewayFactory } from "../core/model/ports/out/model-gateway.factory.ts";
import type { AskQuestionsPort } from "../core/question/ports/in/ask-questions.port.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import type { ApplyTaskChangesPort } from "../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelThreadTaskPort } from "../core/task/ports/in/cancel-thread-task.port.ts";
import type { ChargeTaskPort } from "../core/task/ports/in/charge-task.port.ts";
import type { FailTaskPort } from "../core/task/ports/in/fail-task.port.ts";
import type { FailTaskRunPort } from "../core/task/ports/in/fail-task-run.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { NotifyTaskCallerPort } from "../core/task/ports/in/notify-task-caller.port.ts";
import type { SettleTaskRunPort } from "../core/task/ports/in/settle-task-run.port.ts";
import type { StartTaskRunPort } from "../core/task/ports/in/start-task-run.port.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import type { AgentRunner } from "../core/turn/ports/out/agent.runner.ts";
import type { TurnRepository } from "../core/turn/ports/out/turn.repository.ts";

export type EngineModuleDeps = {
  store: Transactional &
    AuditLog &
    Pick<MessageQueue, "complete" | "get" | "release"> & {
      tasks: TaskRepository;
      turns: TurnRepository;
    };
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
  store: Transactional & { tasks: TaskRepository };
  endThread: EndThreadPort;
  cancelThreadTask: CancelThreadTaskPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  events: EventPublisher;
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

export type DispatcherModuleDeps = Omit<
  DispatcherDeps,
  | "queue"
  | "findThreadTask"
  | "getThreadContext"
  | "startTurn"
  | "unclaimTurn"
  | "denyTurn"
  | "releaseTurn"
  | "failTaskRun"
> & {
  store: Transactional &
    DispatcherDeps["queue"] &
    Pick<MessageQueue, "get" | "unclaim"> &
    AuditLog;
  /** The task use cases a turn calls when it starts and when it does not commit. */
  tasks: {
    findThreadTask: FindThreadTaskPort;
    startTaskRun: StartTaskRunPort;
    failTaskRun: FailTaskRunPort;
    releaseTurn: ReleaseTurnPort;
    getThreadContext: GetThreadContextPort;
  };
};

export function dispatcherProcess({
  store,
  tasks,
  ...d
}: DispatcherModuleDeps): DispatcherProcess {
  const unitOfWork = new SqliteUnitOfWork(store);
  return new DispatcherProcess({
    ...d,
    queue: store,
    findThreadTask: tasks.findThreadTask,
    getThreadContext: tasks.getThreadContext,
    startTurn: new StartTurnUseCase(unitOfWork, store, tasks.startTaskRun),
    unclaimTurn: new UnclaimTurnUseCase(unitOfWork, store),
    denyTurn: new DenyTurnUseCase(unitOfWork, store, store),
    releaseTurn: tasks.releaseTurn,
    failTaskRun: tasks.failTaskRun,
  });
}

export type WatchdogModuleDeps = Omit<
  WatchdogDeps,
  "queue" | "findThreadTask" | "settleStalledTurn" | "announceEndedThreads"
> & {
  store: Transactional &
    WatchdogDeps["queue"] &
    Pick<MessageQueue, "fail" | "get" | "maxAttempts" | "release"> & {
      tasks: TaskRepository;
    };
  tasks: {
    findThreadTask: FindThreadTaskPort;
    failTask: FailTaskPort;
    notifyTaskCaller: NotifyTaskCallerPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
  };
};

export function watchdogProcess({
  store,
  tasks,
  ...d
}: WatchdogModuleDeps): WatchdogProcess {
  return new WatchdogProcess({
    ...d,
    queue: store,
    findThreadTask: tasks.findThreadTask,
    settleStalledTurn: new SettleStalledTurnUseCase(
      new SqliteUnitOfWork(store),
      store,
      store.tasks,
      tasks.failTask,
      tasks.notifyTaskCaller,
      d.cancels,
    ),
    announceEndedThreads: tasks.announceEndedThreads,
  });
}

/** Cancelling apart: the CLI has it and lacks what a commit needs. */
export function cancellingModule(d: CancellingModuleDeps): CancellingModule {
  const cancelThread = new CancelThreadUseCase(
    new SqliteUnitOfWork(d.store),
    d.endThread,
    d.cancelThreadTask,
    d.announceEndedThreads,
    d.events,
    d.cancels,
  );
  return {
    cancelThread,
    stopTask: new StopTaskUseCase(d.store.tasks, cancelThread),
  };
}

export type NativeRunnerModuleDeps = {
  store: Pick<MessageQueue, "history"> & { tasks: TaskRepository };
  tasks: {
    getThreadContext: GetThreadContextPort;
    commitTurn: CommitTurnPort;
    releaseTurn: ReleaseTurnPort;
    chargeTask: ChargeTaskPort;
  };
  models: ModelGatewayFactory;
  capabilities: CapabilityGateway;
  runToolCall: RunToolCallPort;
  clock: Clock;
  events?: EventPublisher | undefined;
};

/** The runner of `runner: native` agents. */
export function nativeRunnerModule(d: NativeRunnerModuleDeps): {
  native: AgentRunner;
} {
  return {
    native: new NativeRunner(
      d.store,
      d.store.tasks,
      d.models,
      d.capabilities,
      d.tasks.getThreadContext,
      d.runToolCall,
      d.tasks.commitTurn,
      d.tasks.releaseTurn,
      d.tasks.chargeTask,
      d.clock,
      d.events,
    ),
  };
}

export type CodeRunnerModuleDeps = {
  store: Pick<MessageQueue, "history">;
  tasks: {
    getThreadContext: GetThreadContextPort;
    commitTurn: CommitTurnPort;
    releaseTurn: ReleaseTurnPort;
  };
  runToolCall: RunToolCallPort;
  ids: IdGenerator;
  clock: Clock;
};

/** The runner of `runner: code` agents. */
export function codeRunnerModule(d: CodeRunnerModuleDeps): {
  code: AgentRunner;
} {
  return {
    code: new CodeRunner(
      d.store,
      d.tasks.getThreadContext,
      d.runToolCall,
      d.tasks.commitTurn,
      d.tasks.releaseTurn,
      d.ids,
      d.clock,
    ),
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
