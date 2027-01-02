// The use cases of a task's lifecycle, built by hand over one store and event
// bus (ADR 0206). The server needs them before the gate and the agents
// exist; `task.module.ts` builds the rest over them.

import { RegistryTaskHoldReader } from "../adapters/out/registry/registry-task-hold.reader.ts";
import type { Transactional } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import { ApplyTaskChangesUseCase } from "../core/task/commands/apply-task-changes/apply-task-changes.use-case.ts";
import { CancelSubtasksUseCase } from "../core/task/commands/cancel-subtasks/cancel-subtasks.use-case.ts";
import { CancelThreadTaskUseCase } from "../core/task/commands/cancel-thread-task/cancel-thread-task.use-case.ts";
import { ChargeTaskUseCase } from "../core/task/commands/charge-task/charge-task.use-case.ts";
import { FailTaskUseCase } from "../core/task/commands/fail-task/fail-task.use-case.ts";
import { FailTaskRunUseCase } from "../core/task/commands/fail-task-run/fail-task-run.use-case.ts";
import { MoveTaskUseCase } from "../core/task/commands/move-task/move-task.use-case.ts";
import { NotifyTaskCallerUseCase } from "../core/task/commands/notify-task-caller/notify-task-caller.use-case.ts";
import { RecordTaskEventUseCase } from "../core/task/commands/record-task-event/record-task-event.use-case.ts";
import { RecordTaskToolCallUseCase } from "../core/task/commands/record-task-tool-call/record-task-tool-call.use-case.ts";
import { SettleTaskRunUseCase } from "../core/task/commands/settle-task-run/settle-task-run.use-case.ts";
import { StartTaskRunUseCase } from "../core/task/commands/start-task-run/start-task-run.use-case.ts";
import { WithdrawTaskQuestionUseCase } from "../core/task/commands/withdraw-task-question/withdraw-task-question.use-case.ts";
import type { ApplyTaskChangesPort } from "../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelSubtasksPort } from "../core/task/ports/in/cancel-subtasks.port.ts";
import type { CancelThreadTaskPort } from "../core/task/ports/in/cancel-thread-task.port.ts";
import type { ChargeTaskPort } from "../core/task/ports/in/charge-task.port.ts";
import type { CheckThreadQuietPort } from "../core/task/ports/in/check-thread-quiet.port.ts";
import type { FailTaskPort } from "../core/task/ports/in/fail-task.port.ts";
import type { FailTaskRunPort } from "../core/task/ports/in/fail-task-run.port.ts";
import type { FindQuietQuestionPort } from "../core/task/ports/in/find-quiet-question.port.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { GetTaskPort } from "../core/task/ports/in/get-task.port.ts";
import type { ListLatestTaskEventsPort } from "../core/task/ports/in/list-latest-task-events.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../core/task/ports/in/list-task-events-of-type.port.ts";
import type { ListTasksPort } from "../core/task/ports/in/list-tasks.port.ts";
import type { NotifyTaskCallerPort } from "../core/task/ports/in/notify-task-caller.port.ts";
import type { RecordTaskEventPort } from "../core/task/ports/in/record-task-event.port.ts";
import type { RecordTaskToolCallPort } from "../core/task/ports/in/record-task-tool-call.port.ts";
import type { SettleTaskRunPort } from "../core/task/ports/in/settle-task-run.port.ts";
import type { StartTaskRunPort } from "../core/task/ports/in/start-task-run.port.ts";
import type { WithdrawTaskQuestionPort } from "../core/task/ports/in/withdraw-task-question.port.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import type { TaskBranchReader } from "../core/task/ports/out/task-branch.reader.ts";
import type { TaskHoldReader } from "../core/task/ports/out/task-hold.reader.ts";
import { CheckThreadQuietUseCase } from "../core/task/queries/check-thread-quiet/check-thread-quiet.use-case.ts";
import { FindQuietQuestionUseCase } from "../core/task/queries/find-quiet-question/find-quiet-question.use-case.ts";
import { FindTaskChainUseCase } from "../core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { FindThreadTaskUseCase } from "../core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { GetTaskUseCase } from "../core/task/queries/get-task/get-task.use-case.ts";
import { ListLatestTaskEventsUseCase } from "../core/task/queries/list-latest-task-events/list-latest-task-events.use-case.ts";
import { ListRecentTasksUseCase } from "../core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import { ListSubtasksUseCase } from "../core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { ListTaskEventsOfTypeUseCase } from "../core/task/queries/list-task-events-of-type/list-task-events-of-type.use-case.ts";
import { ListTasksUseCase } from "../core/task/queries/list-tasks/list-tasks.use-case.ts";
import type { FeatureRepositories } from "../features/types.ts";
import type { MessageModule } from "./message.module.ts";
import type { Reads } from "./reads.module.ts";

/** With the ports of a thread's end, which its callers need beside these. */
export type TaskLifecycleModule = MessageModule &
  Pick<Reads, "listPendingApprovals" | "listPendingQuestions"> & {
    applyTaskChanges: ApplyTaskChangesPort;
    cancelSubtasks: CancelSubtasksPort;
    cancelThreadTask: CancelThreadTaskPort;
    chargeTask: ChargeTaskPort;
    checkThreadQuiet: CheckThreadQuietPort;
    failTask: FailTaskPort;
    failTaskRun: FailTaskRunPort;
    findThreadTask: FindThreadTaskPort;
    findTaskChain: FindTaskChainPort;
    getTask: GetTaskPort;
    listLatestTaskEvents: ListLatestTaskEventsPort;
    listRecentTasks: ListRecentTasksPort;
    listSubtasks: ListSubtasksPort;
    listTaskEventsOfType: ListTaskEventsOfTypePort;
    listTasks: ListTasksPort;
    notifyTaskCaller: NotifyTaskCallerPort;
    recordTaskEvent: RecordTaskEventPort;
    recordTaskToolCall: RecordTaskToolCallPort;
    settleTaskRun: SettleTaskRunPort;
    startTaskRun: StartTaskRunPort;
    taskHolds: TaskHoldReader;
    findQuietQuestion: FindQuietQuestionPort;
    withdrawTaskQuestion: WithdrawTaskQuestionPort;
  };

export type TaskReadsModule = {
  findThreadTask: FindThreadTaskPort;
  findTaskChain: FindTaskChainPort;
  listRecentTasks: ListRecentTasksPort;
  listSubtasks: ListSubtasksPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
  getTask: GetTaskPort;
};

/** The task reads that need only the repository, for what is built without the whole module. */
export function taskReadsModule(tasks: TaskRepository): TaskReadsModule {
  return {
    findThreadTask: new FindThreadTaskUseCase(tasks),
    findTaskChain: new FindTaskChainUseCase(tasks),
    listRecentTasks: new ListRecentTasksUseCase(tasks),
    listSubtasks: new ListSubtasksUseCase(tasks),
    listTaskEventsOfType: new ListTaskEventsOfTypeUseCase(tasks),
    // Answered by a server without a gate too.
    getTask: new GetTaskUseCase(tasks),
  };
}

export function taskLifecycleModule({
  store,
  reads,
  events,
  clock,
  message,
  taskBranches = { unmerged: () => null },
}: {
  store: MessageQueue &
    AuditLog &
    Transactional &
    FeatureRepositories & { tasks: TaskRepository };
  /** From `readsModule`, over the same store. */
  reads: Reads;
  events: EventPublisher;
  clock: Clock;
  /** From `messageModule`, over the same store and bus. */
  message: MessageModule;
  /** Where a task's work is; none for a caller that runs no turns. */
  taskBranches?: TaskBranchReader;
}): TaskLifecycleModule {
  const { tasks } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  const moveTask = new MoveTaskUseCase(tasks, clock);
  const { endThread, dismissThreadWaits, announceEndedThreads, sendMessage } =
    message;
  const { checkThreadBusy } = message;
  const notifyTaskCaller = new NotifyTaskCallerUseCase(sendMessage);
  const cancelSubtasks = new CancelSubtasksUseCase(tasks, moveTask, endThread);
  const chargeTask = new ChargeTaskUseCase(tasks, unitOfWork);
  const failTask = new FailTaskUseCase(
    moveTask,
    endThread,
    dismissThreadWaits,
    cancelSubtasks,
    notifyTaskCaller,
  );
  const checkThreadQuiet = new CheckThreadQuietUseCase(
    tasks,
    checkThreadBusy,
    reads.listPendingApprovals,
    reads.listPendingQuestions,
  );
  const taskHolds = new RegistryTaskHoldReader(store);
  return {
    ...message,
    checkThreadQuiet,
    taskHolds,
    applyTaskChanges: new ApplyTaskChangesUseCase(
      tasks,
      moveTask,
      message.cancelThreadMessages,
      sendMessage,
      endThread,
      cancelSubtasks,
      notifyTaskCaller,
      failTask,
      clock,
    ),
    cancelSubtasks,
    cancelThreadTask: new CancelThreadTaskUseCase(
      moveTask,
      cancelSubtasks,
      notifyTaskCaller,
    ),
    chargeTask,
    // A read a server without a gate answers too.
    listLatestTaskEvents: new ListLatestTaskEventsUseCase(tasks),
    failTask,
    failTaskRun: new FailTaskRunUseCase(
      tasks,
      message.findMessage,
      message.failMessage,
      store.maxAttempts,
      checkThreadBusy,
      unitOfWork,
      events,
      failTask,
      notifyTaskCaller,
      announceEndedThreads,
      taskBranches,
    ),
    ...reads,
    listTasks: new ListTasksUseCase(tasks),
    notifyTaskCaller,
    recordTaskEvent: new RecordTaskEventUseCase(tasks),
    recordTaskToolCall: new RecordTaskToolCallUseCase(
      tasks,
      message.findMessage,
    ),
    settleTaskRun: new SettleTaskRunUseCase(
      tasks,
      moveTask,
      checkThreadQuiet,
      taskHolds,
      chargeTask,
      failTask,
      notifyTaskCaller,
    ),
    startTaskRun: new StartTaskRunUseCase(tasks, moveTask),
    findQuietQuestion: new FindQuietQuestionUseCase(tasks),
    withdrawTaskQuestion: new WithdrawTaskQuestionUseCase(tasks, moveTask),
  };
}
