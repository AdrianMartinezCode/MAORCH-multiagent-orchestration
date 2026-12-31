// Every use case a task's callers need, built by hand over the lifecycle module
// (ADR 0206): creating, answering, cancelling and reading tasks from outside a
// turn. It needs the gate and the definitions, so it is built after them.

import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { ListAgentsPort } from "../core/agent/ports/in/list-agents.port.ts";
import type { ResolveTaskTargetPort } from "../core/agent/ports/in/resolve-task-target.port.ts";
import { ListAgentsUseCase } from "../core/agent/queries/list-agents/list-agents.use-case.ts";
import { ResolveTaskTargetUseCase } from "../core/agent/queries/resolve-task-target/resolve-task-target.use-case.ts";
import type { CancelRegistry } from "../core/app/cancel.ts";
import type { EffectSink } from "../core/app/chain/types.ts";
import { AuthorizeActionUseCase } from "../core/gate/commands/authorize-action/authorize-action.use-case.ts";
import type { AuthorizeActionPort } from "../core/gate/ports/in/authorize-action.port.ts";
import { CancelTaskUseCase } from "../core/task/commands/cancel-task/cancel-task.use-case.ts";
import { ChangeTasksUseCase } from "../core/task/commands/change-tasks/change-tasks.use-case.ts";
import { CreateTaskUseCase } from "../core/task/commands/create-task/create-task.use-case.ts";
import { ReplyTaskUseCase } from "../core/task/commands/reply-task/reply-task.use-case.ts";
import type { CancelTaskPort } from "../core/task/ports/in/cancel-task.port.ts";
import type { ChangeTasksPort } from "../core/task/ports/in/change-tasks.port.ts";
import type { CheckTaskActionPort } from "../core/task/ports/in/check-task-action.port.ts";
import type { CreateTaskPort } from "../core/task/ports/in/create-task.port.ts";
import type { FindDelegationFactsPort } from "../core/task/ports/in/find-delegation-facts.port.ts";
import type { GetTaskPort } from "../core/task/ports/in/get-task.port.ts";
import type { GetTaskPagePort } from "../core/task/ports/in/get-task-page.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTasksPort } from "../core/task/ports/in/list-tasks.port.ts";
import type { ListTasksWaitingOnHumanPort } from "../core/task/ports/in/list-tasks-waiting-on-human.port.ts";
import type { ReadTaskEventsPort } from "../core/task/ports/in/read-task-events.port.ts";
import type { ReadTaskFeedPort } from "../core/task/ports/in/read-task-feed.port.ts";
import type { ReplyTaskPort } from "../core/task/ports/in/reply-task.port.ts";
import type { ResolveTaskWorkspacePort } from "../core/task/ports/in/resolve-task-workspace.port.ts";
import type { WaitForTaskPort } from "../core/task/ports/in/wait-for-task.port.ts";
import type { WatchTaskPort } from "../core/task/ports/in/watch-task.port.ts";
import { CheckTaskActionUseCase } from "../core/task/queries/check-task-action/check-task-action.use-case.ts";
import { FindDelegationFactsUseCase } from "../core/task/queries/find-delegation-facts/find-delegation-facts.use-case.ts";
import { GetTaskUseCase } from "../core/task/queries/get-task/get-task.use-case.ts";
import { GetTaskPageUseCase } from "../core/task/queries/get-task-page/get-task-page.use-case.ts";
import { ListRecentTasksUseCase } from "../core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import { ListSubtasksUseCase } from "../core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { ListTasksUseCase } from "../core/task/queries/list-tasks/list-tasks.use-case.ts";
import { ListTasksWaitingOnHumanUseCase } from "../core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.use-case.ts";
import { ReadTaskEventsUseCase } from "../core/task/queries/read-task-events/read-task-events.use-case.ts";
import { ReadTaskFeedUseCase } from "../core/task/queries/read-task-feed/read-task-feed.use-case.ts";
import { ResolveTaskWorkspaceUseCase } from "../core/task/queries/resolve-task-workspace/resolve-task-workspace.use-case.ts";
import { WaitForTaskUseCase } from "../core/task/queries/wait-for-task/wait-for-task.use-case.ts";
import { WatchTaskUseCase } from "../core/task/queries/watch-task/watch-task.use-case.ts";
import type { Clock } from "../ports/clock.ts";
import type { Definitions } from "../ports/definitions.ts";
import type { EventPublisher } from "../ports/events.ts";
import type { Gate } from "../ports/gate.ts";
import type { Ids } from "../ports/ids.ts";
import type { Store } from "../ports/store/store.ts";
import type { Workspace } from "../ports/workspace.ts";
import type { TaskLifecycleModule } from "./task-lifecycle.module.ts";

export type TaskModule = TaskLifecycleModule & {
  authorizeAction: AuthorizeActionPort;
  listAgents: ListAgentsPort;
  resolveTaskTarget: ResolveTaskTargetPort;
  changeTasks: ChangeTasksPort;
  createTask: CreateTaskPort;
  replyTask: ReplyTaskPort;
  cancelTask: CancelTaskPort;
  checkTaskAction: CheckTaskActionPort;
  findDelegationFacts: FindDelegationFactsPort;
  resolveTaskWorkspace: ResolveTaskWorkspacePort;
  getTask: GetTaskPort;
  listTasks: ListTasksPort;
  listSubtasks: ListSubtasksPort;
  listRecentTasks: ListRecentTasksPort;
  listTasksWaitingOnHuman: ListTasksWaitingOnHumanPort;
  getTaskPage: GetTaskPagePort;
  readTaskEvents: ReadTaskEventsPort;
  watchTask: WatchTaskPort;
  waitForTask: WaitForTaskPort;
  readTaskFeed: ReadTaskFeedPort;
};

export function taskModule({
  lifecycle,
  store,
  gate,
  definitions,
  workspace,
  clock,
  ids,
  events,
  cancels,
  pollMs,
  effects,
}: {
  lifecycle: TaskLifecycleModule;
  store: Pick<Store, "tasks" | "approvals" | "questions" | "audit"> &
    ConstructorParameters<typeof SqliteUnitOfWork>[0];
  gate: Gate;
  definitions: Definitions;
  /** Normalises the folder a new task names (ADR 0073). */
  workspace: Workspace;
  clock: Clock;
  ids: Ids;
  events: EventPublisher;
  /** Running turns, so a cancel stops them (ADR 0058). */
  cancels?: CancelRegistry;
  /** How often a wait looks at the store; 250 ms by default. */
  pollMs?: number;
  /** Records the effects the chain applied; tests pass one. */
  effects?: EffectSink;
}): TaskModule {
  const { tasks, approvals, questions } = store;
  const authorizeAction = new AuthorizeActionUseCase(gate, store, effects);
  const listAgents = new ListAgentsUseCase(definitions);
  const resolveTaskTarget = new ResolveTaskTargetUseCase(definitions);
  const changeTasks = new ChangeTasksUseCase(
    new SqliteUnitOfWork(store),
    lifecycle.applyTaskChanges,
    events,
    cancels,
  );
  const checkTaskAction = new CheckTaskActionUseCase(
    tasks,
    approvals,
    questions,
  );
  const findDelegationFacts = new FindDelegationFactsUseCase(tasks);
  const resolveTaskWorkspace = new ResolveTaskWorkspaceUseCase(
    definitions,
    workspace,
  );
  const getTask = new GetTaskUseCase(tasks);
  return {
    ...lifecycle,
    authorizeAction,
    listAgents,
    resolveTaskTarget,
    changeTasks,
    createTask: new CreateTaskUseCase(
      resolveTaskTarget,
      checkTaskAction,
      definitions,
      resolveTaskWorkspace,
      findDelegationFacts,
      authorizeAction,
      ids,
      changeTasks,
      tasks,
    ),
    replyTask: new ReplyTaskUseCase(
      checkTaskAction,
      authorizeAction,
      changeTasks,
      tasks,
    ),
    cancelTask: new CancelTaskUseCase(
      checkTaskAction,
      authorizeAction,
      changeTasks,
      tasks,
    ),
    checkTaskAction,
    findDelegationFacts,
    resolveTaskWorkspace,
    getTask,
    listTasks: new ListTasksUseCase(tasks),
    listSubtasks: new ListSubtasksUseCase(tasks),
    listRecentTasks: new ListRecentTasksUseCase(tasks),
    listTasksWaitingOnHuman: new ListTasksWaitingOnHumanUseCase(
      approvals,
      questions,
    ),
    getTaskPage: new GetTaskPageUseCase(tasks),
    readTaskEvents: new ReadTaskEventsUseCase(tasks),
    watchTask: new WatchTaskUseCase(getTask, tasks, clock, pollMs),
    waitForTask: new WaitForTaskUseCase(getTask, clock, pollMs),
    readTaskFeed: new ReadTaskFeedUseCase(tasks),
  };
}
