// Every use case a task's callers need, built by hand over the lifecycle module
// (ADR 0206): creating, answering, cancelling and reading tasks from outside a
// turn. It takes the gate's and the agents' ports, so it is built after them.

import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { FindAgentPort } from "../core/agent/ports/in/find-agent.port.ts";
import type { ListAgentsPort } from "../core/agent/ports/in/list-agents.port.ts";
import type { ResolveTaskTargetPort } from "../core/agent/ports/in/resolve-task-target.port.ts";
import { ListPendingApprovalsUseCase } from "../core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import type { AuthorizeActionPort } from "../core/gate/ports/in/authorize-action.port.ts";
import type { PluginRoot } from "../core/plugin/domain/model/plugin-root.ts";
import { ListPendingQuestionsUseCase } from "../core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import { CancelTaskUseCase } from "../core/task/commands/cancel-task/cancel-task.use-case.ts";
import { ChangeTasksUseCase } from "../core/task/commands/change-tasks/change-tasks.use-case.ts";
import { CreateTaskUseCase } from "../core/task/commands/create-task/create-task.use-case.ts";
import { ReplyTaskUseCase } from "../core/task/commands/reply-task/reply-task.use-case.ts";
import type { CancelTaskPort } from "../core/task/ports/in/cancel-task.port.ts";
import type { ChangeTasksPort } from "../core/task/ports/in/change-tasks.port.ts";
import type { CheckTaskActionPort } from "../core/task/ports/in/check-task-action.port.ts";
import type { CreateTaskPort } from "../core/task/ports/in/create-task.port.ts";
import type { FindDelegationFactsPort } from "../core/task/ports/in/find-delegation-facts.port.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { GetLatestCursorPort } from "../core/task/ports/in/get-latest-cursor.port.ts";
import type { GetTaskPort } from "../core/task/ports/in/get-task.port.ts";
import type { GetTaskPagePort } from "../core/task/ports/in/get-task-page.port.ts";
import type { ListLatestTaskEventsPort } from "../core/task/ports/in/list-latest-task-events.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../core/task/ports/in/list-task-events-of-type.port.ts";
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
import { FindTaskChainUseCase } from "../core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { FindThreadTaskUseCase } from "../core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { GetLatestCursorUseCase } from "../core/task/queries/get-latest-cursor/get-latest-cursor.use-case.ts";
import { GetTaskUseCase } from "../core/task/queries/get-task/get-task.use-case.ts";
import { GetTaskPageUseCase } from "../core/task/queries/get-task-page/get-task-page.use-case.ts";
import { ListLatestTaskEventsUseCase } from "../core/task/queries/list-latest-task-events/list-latest-task-events.use-case.ts";
import { ListRecentTasksUseCase } from "../core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import { ListSubtasksUseCase } from "../core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { ListTaskEventsOfTypeUseCase } from "../core/task/queries/list-task-events-of-type/list-task-events-of-type.use-case.ts";
import { ListTasksUseCase } from "../core/task/queries/list-tasks/list-tasks.use-case.ts";
import { ListTasksWaitingOnHumanUseCase } from "../core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.use-case.ts";
import { ReadTaskEventsUseCase } from "../core/task/queries/read-task-events/read-task-events.use-case.ts";
import { ReadTaskFeedUseCase } from "../core/task/queries/read-task-feed/read-task-feed.use-case.ts";
import { ResolveTaskWorkspaceUseCase } from "../core/task/queries/resolve-task-workspace/resolve-task-workspace.use-case.ts";
import { WaitForTaskUseCase } from "../core/task/queries/wait-for-task/wait-for-task.use-case.ts";
import { WatchTaskUseCase } from "../core/task/queries/watch-task/watch-task.use-case.ts";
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
  findTaskChain: FindTaskChainPort;
  findThreadTask: FindThreadTaskPort;
  listLatestTaskEvents: ListLatestTaskEventsPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
  listRecentTasks: ListRecentTasksPort;
  listTasksWaitingOnHuman: ListTasksWaitingOnHumanPort;
  getTaskPage: GetTaskPagePort;
  readTaskEvents: ReadTaskEventsPort;
  watchTask: WatchTaskPort;
  waitForTask: WaitForTaskPort;
  readTaskFeed: ReadTaskFeedPort;
  getLatestCursor: GetLatestCursorPort;
};

export function taskModule({
  lifecycle,
  store,
  authorizeAction,
  listAgents,
  resolveTaskTarget,
  findAgent,
  projectRoot,
  workspace,
  clock,
  ids,
  events,
  pollMs,
}: {
  lifecycle: TaskLifecycleModule;
  store: Pick<Store, "tasks" | "approvals" | "questions"> &
    ConstructorParameters<typeof SqliteUnitOfWork>[0];
  /** From `gateModule`. */
  authorizeAction: AuthorizeActionPort;
  /** From `agentModule`. */
  listAgents: ListAgentsPort;
  resolveTaskTarget: ResolveTaskTargetPort;
  findAgent: FindAgentPort;
  /** The project's folders: a workspace is taken relative to its repo. */
  projectRoot: PluginRoot;
  /** Normalises the folder a new task names (ADR 0073). */
  workspace: Workspace;
  clock: Clock;
  ids: IdGenerator;
  events: EventPublisher;
  /** How often a wait looks at the store; 250 ms by default. */
  pollMs?: number;
}): TaskModule {
  const { tasks, approvals, questions } = store;
  const changeTasks = new ChangeTasksUseCase(
    new SqliteUnitOfWork(store),
    lifecycle.applyTaskChanges,
    events,
    lifecycle.announceEndedThreads,
  );
  const listPendingApprovals = new ListPendingApprovalsUseCase(approvals);
  const listPendingQuestions = new ListPendingQuestionsUseCase(questions);
  const checkTaskAction = new CheckTaskActionUseCase(
    tasks,
    listPendingApprovals,
    listPendingQuestions,
  );
  const findDelegationFacts = new FindDelegationFactsUseCase(tasks);
  const resolveTaskWorkspace = new ResolveTaskWorkspaceUseCase(
    findAgent,
    projectRoot,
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
      findAgent,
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
    findTaskChain: new FindTaskChainUseCase(tasks),
    findThreadTask: new FindThreadTaskUseCase(tasks),
    listLatestTaskEvents: new ListLatestTaskEventsUseCase(tasks),
    listTaskEventsOfType: new ListTaskEventsOfTypeUseCase(tasks),
    listRecentTasks: new ListRecentTasksUseCase(tasks),
    listTasksWaitingOnHuman: new ListTasksWaitingOnHumanUseCase(
      listPendingApprovals,
      listPendingQuestions,
    ),
    getTaskPage: new GetTaskPageUseCase(tasks),
    readTaskEvents: new ReadTaskEventsUseCase(tasks),
    watchTask: new WatchTaskUseCase(getTask, tasks, clock, pollMs),
    waitForTask: new WaitForTaskUseCase(getTask, clock, pollMs),
    readTaskFeed: new ReadTaskFeedUseCase(tasks),
    getLatestCursor: new GetLatestCursorUseCase(tasks),
  };
}
