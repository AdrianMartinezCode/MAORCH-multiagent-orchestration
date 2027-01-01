// What `main` gives the features' routes, tools and timers: the task's use
// cases (ADR 0206), the stores and the ports they call.

import type { ListAgentsPort } from "../core/agent/ports/in/list-agents.port.ts";
import type { CancelThreadPort } from "../core/engine/cancel-thread/cancel-thread.port.ts";
import type {
  ApprovalUseCases,
  EntityDeps,
} from "../core/engine/entity-use-cases.ts";
import type { RunningTurnRegistry } from "../core/engine/running-turn.registry.ts";
import type { StopTaskPort } from "../core/engine/stop-task/stop-task.port.ts";
import type { AuthenticateExternalCallerPort } from "../core/external-caller/ports/in/authenticate-external-caller.port.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../core/message/ports/in/dismiss-stale-waits.port.ts";
import type { EndThreadPort } from "../core/message/ports/in/end-thread.port.ts";
import type { SendMessagePort } from "../core/message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../core/message/ports/out/message.queue.ts";
import type { ThreadReader } from "../core/message/ports/out/thread.reader.ts";
import type { AnswerQuestionPort } from "../core/question/ports/in/answer-question.port.ts";
import type { ConfirmAnswerPort } from "../core/question/ports/in/confirm-answer.port.ts";
import type { ListPendingQuestionsPort } from "../core/question/ports/in/list-pending-questions.port.ts";
import type { RelayAnswerPort } from "../core/question/ports/in/relay-answer.port.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import type { CreateFollowedTaskPort } from "../core/subscription/ports/in/create-followed-task.port.ts";
import type { SubscribePort } from "../core/subscription/ports/in/subscribe.port.ts";
import type { ApplyTaskChangesPort } from "../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelTaskPort } from "../core/task/ports/in/cancel-task.port.ts";
import type { CancelThreadTaskPort } from "../core/task/ports/in/cancel-thread-task.port.ts";
import type { CheckThreadEndedPort } from "../core/task/ports/in/check-thread-ended.port.ts";
import type { CreateTaskPort } from "../core/task/ports/in/create-task.port.ts";
import type { GetLatestCursorPort } from "../core/task/ports/in/get-latest-cursor.port.ts";
import type { GetTaskPort } from "../core/task/ports/in/get-task.port.ts";
import type { GetTaskPagePort } from "../core/task/ports/in/get-task-page.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTasksPort } from "../core/task/ports/in/list-tasks.port.ts";
import type { ListTasksWaitingOnHumanPort } from "../core/task/ports/in/list-tasks-waiting-on-human.port.ts";
import type { ReadTaskEventsPort } from "../core/task/ports/in/read-task-events.port.ts";
import type { ReadTaskFeedPort } from "../core/task/ports/in/read-task-feed.port.ts";
import type { ReplyTaskPort } from "../core/task/ports/in/reply-task.port.ts";
import type { WaitForTaskPort } from "../core/task/ports/in/wait-for-task.port.ts";
import type { WatchTaskPort } from "../core/task/ports/in/watch-task.port.ts";
import type { AnnotateTasksPort } from "../core/workflow/ports/in/annotate-tasks.port.ts";
import type { FindWorkflowPort } from "../core/workflow/ports/in/find-workflow.port.ts";
import type { ListThreadWorkflowsPort } from "../core/workflow/ports/in/list-thread-workflows.port.ts";
import type { ListWorkflowsPort } from "../core/workflow/ports/in/list-workflows.port.ts";
import type {
  FeatureRepositories,
  Repositories,
  Transactional,
} from "../ports/store/store.ts";
import type { Workspace } from "../ports/workspace.ts";
import type { FeatureUseCases } from "./types.ts";

/** The use cases of tasks and of a thread's end that features and entry points call (ADR 0206). */
export type FeatureTasks = {
  endThread: EndThreadPort;
  dismissStaleWaits: DismissStaleWaitsPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  checkThreadEnded: CheckThreadEndedPort;
  sendMessage: SendMessagePort;
  applyTaskChanges: ApplyTaskChangesPort;
  cancelThreadTask: CancelThreadTaskPort;
  createTask: CreateTaskPort;
  replyTask: ReplyTaskPort;
  cancelTask: CancelTaskPort;
  /** A thread's end by the human (ADR 0058), and a task's. */
  cancelThread: CancelThreadPort;
  stopTask: StopTaskPort;
  getTask: GetTaskPort;
  listTasks: ListTasksPort;
  listSubtasks: ListSubtasksPort;
  listRecentTasks: ListRecentTasksPort;
  listTasksWaitingOnHuman: ListTasksWaitingOnHumanPort;
  getTaskPage: GetTaskPagePort;
  readTaskEvents: ReadTaskEventsPort;
  watchTask: WatchTaskPort;
  waitForTask: WaitForTaskPort;
  listAgents: ListAgentsPort;
  readTaskFeed: ReadTaskFeedPort;
  getLatestCursor: GetLatestCursorPort;
  answerQuestion: AnswerQuestionPort;
  confirmAnswer: ConfirmAnswerPort;
  relayAnswer: RelayAnswerPort;
  listPendingQuestions: ListPendingQuestionsPort;
};

/** What features ask of what outside sessions follow (ADR 0118, 0206). */
export type FeatureSubscriptions = {
  subscribe: SubscribePort;
  createFollowedTask: CreateFollowedTaskPort;
};

/** What is asked about workflows and their runs (ADR 0206). */
export type FeatureWorkflowViews = {
  annotateTasks: AnnotateTasksPort;
  listThreadWorkflows: ListThreadWorkflowsPort;
  listWorkflows: ListWorkflowsPort;
  findWorkflow: FindWorkflowPort;
};

/**
 * What the feature routes, tools and timers use: the
 * queue, the audit log, transactions, the entity repositories they read and
 * the repositories features own (`FeatureRepositories`).
 */
export type FeatureStore = Pick<
  MessageQueue,
  "maxAttempts" | "enqueue" | "get" | "fail" | "cancelThread"
> &
  Transactional &
  AuditLog &
  Pick<ThreadReader, "threadMessages"> &
  Pick<Repositories, "tasks" | "approvals" | "questions"> &
  FeatureRepositories;

export type FeatureDeps = {
  store: FeatureStore;
  /** What the features offer, each its own use cases. */
  features: FeatureUseCases;
  /** The task's use cases (ADR 0206). */
  tasks: FeatureTasks;
  /** The approval's use cases (ADR 0206). */
  approvals: ApprovalUseCases;
  workflowViews: FeatureWorkflowViews;
  /** What outside sessions follow and are told (ADR 0118). */
  subscriptions: FeatureSubscriptions;
  /** Checks an outside caller's token (ADR 0066). */
  authenticateExternalCaller: AuthenticateExternalCallerPort;
  gate: ActionPolicy;
  /** Normalises the folder a new task names (ADR 0073). */
  workspace: Workspace;
  clock: Clock;
  /** Makes the ids of what is created here. */
  ids: IdGenerator;
  events?: EventPublisher;
  /** Running turns, so a cancel stops them (ADR 0058). */
  cancels?: RunningTurnRegistry;
  /** How often a task's event stream looks at the store; tests make it short. */
  pollMs?: number;
  /** The plugin registry file the plugin tools read and write (ADR 0154); none means this server has no registry. */
  pluginsFile?: string;
  /** Where agents' notes live, for the memory tools of outside sessions (ADR 0169); the default `data/memory` when unset. */
  memoryRoot?: string;
  /** The folder of the agents' instance worktrees when it is not the default, so an eval run finds a trial's folder (ADR 0162). */
  worktreesDir?: string;
  /** Turns the server runs at once, when this process is the server; a feature may keep its own parallel work within it (ADR 0168). */
  parallel?: number;
} & EntityDeps;
