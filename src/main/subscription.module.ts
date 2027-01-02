// The subscription's use cases (ADR 0206), built by hand over one store.

import { RegistryNoticeHintReader } from "../adapters/out/registry/registry-notice-hint.reader.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CheckAgentExistsPort } from "../core/agent/ports/in/check-agent-exists.port.ts";
import type { ListPendingApprovalsPort } from "../core/approval/ports/in/list-pending-approvals.port.ts";
import type { CheckAnswerTrustPort } from "../core/question/ports/in/check-answer-trust.port.ts";
import type { ListPendingQuestionsPort } from "../core/question/ports/in/list-pending-questions.port.ts";
import type { Clock } from "../core/shared/clock.ts";
import { ClaimSubscriptionsUseCase } from "../core/subscription/commands/claim-subscriptions/claim-subscriptions.use-case.ts";
import { CreateFollowedTaskUseCase } from "../core/subscription/commands/create-followed-task/create-followed-task.use-case.ts";
import { DeliverNoticesUseCase } from "../core/subscription/commands/deliver-notices/deliver-notices.use-case.ts";
import { SubscribeUseCase } from "../core/subscription/commands/subscribe/subscribe.use-case.ts";
import { UnsubscribeUseCase } from "../core/subscription/commands/unsubscribe/unsubscribe.use-case.ts";
import { WaitForNoticesUseCase } from "../core/subscription/commands/wait-for-notices/wait-for-notices.use-case.ts";
import type { ClaimSubscriptionsPort } from "../core/subscription/ports/in/claim-subscriptions.port.ts";
import type { CreateFollowedTaskPort } from "../core/subscription/ports/in/create-followed-task.port.ts";
import type { DeliverNoticesPort } from "../core/subscription/ports/in/deliver-notices.port.ts";
import type { FindPendingNoticesPort } from "../core/subscription/ports/in/find-pending-notices.port.ts";
import type { ListSubscriptionsPort } from "../core/subscription/ports/in/list-subscriptions.port.ts";
import type { SubscribePort } from "../core/subscription/ports/in/subscribe.port.ts";
import type { UnsubscribePort } from "../core/subscription/ports/in/unsubscribe.port.ts";
import type { WaitForNoticesPort } from "../core/subscription/ports/in/wait-for-notices.port.ts";
import type { SubscriptionRepository } from "../core/subscription/ports/out/subscription.repository.ts";
import { CheckTargetUseCase } from "../core/subscription/queries/check-target/check-target.use-case.ts";
import { FindPendingNoticesUseCase } from "../core/subscription/queries/find-pending-notices/find-pending-notices.use-case.ts";
import { ListSubscriptionsUseCase } from "../core/subscription/queries/list-subscriptions/list-subscriptions.use-case.ts";
import type { CreateTaskPort } from "../core/task/ports/in/create-task.port.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { GetLatestCursorPort } from "../core/task/ports/in/get-latest-cursor.port.ts";
import type { ListTasksPort } from "../core/task/ports/in/list-tasks.port.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import { ReadEventsSinceUseCase } from "../core/task/queries/read-events-since/read-events-since.use-case.ts";

export type SubscriptionModule = {
  subscribe: SubscribePort;
  unsubscribe: UnsubscribePort;
  claim: ClaimSubscriptionsPort;
  findPendingNotices: FindPendingNoticesPort;
  deliverNotices: DeliverNoticesPort;
  waitForNotices: WaitForNoticesPort;
  list: ListSubscriptionsPort;
  createFollowedTask: CreateFollowedTaskPort;
};

export function subscriptionModule({
  store,
  clock,
  checkAgentExists,
  createTask,
  getLatestCursor,
  listTasks,
  listPendingApprovals,
  listPendingQuestions,
  checkAnswerTrust,
  findTaskChain,
}: {
  /** From `taskLifecycleModule`. */
  findTaskChain: FindTaskChainPort;
  store: {
    subscriptions: SubscriptionRepository;
    tasks: TaskRepository;
  } & ConstructorParameters<typeof SqliteUnitOfWork>[0];
  clock: Clock;
  /** From `agentModule`: a followed agent must exist. */
  checkAgentExists: CheckAgentExistsPort;
  /** From `taskModule`, so it is built first, as the two below. */
  createTask: CreateTaskPort;
  getLatestCursor: GetLatestCursorPort;
  listTasks: ListTasksPort;
  /** From `approvalModule`. */
  listPendingApprovals: ListPendingApprovalsPort;
  /** From `questionModule`. */
  listPendingQuestions: ListPendingQuestionsPort;
  checkAnswerTrust: CheckAnswerTrustPort;
}): SubscriptionModule {
  const { subscriptions, tasks } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  const checkTarget = new CheckTargetUseCase(findTaskChain, checkAgentExists);
  const findPendingNotices = new FindPendingNoticesUseCase(
    subscriptions,
    new ReadEventsSinceUseCase(tasks),
    findTaskChain,
    listPendingApprovals,
    listPendingQuestions,
    checkAnswerTrust,
    new RegistryNoticeHintReader(),
  );
  const deliverNotices = new DeliverNoticesUseCase(
    subscriptions,
    findPendingNotices,
    findTaskChain,
    unitOfWork,
  );
  const subscribe = new SubscribeUseCase(
    subscriptions,
    checkTarget,
    getLatestCursor,
    unitOfWork,
    clock,
  );
  return {
    subscribe,
    createFollowedTask: new CreateFollowedTaskUseCase(createTask, subscribe),
    unsubscribe: new UnsubscribeUseCase(subscriptions, checkTarget),
    claim: new ClaimSubscriptionsUseCase(
      subscriptions,
      checkTarget,
      findTaskChain,
      getLatestCursor,
      unitOfWork,
      clock,
    ),
    findPendingNotices,
    deliverNotices,
    waitForNotices: new WaitForNoticesUseCase(
      findPendingNotices,
      deliverNotices,
      clock,
    ),
    list: new ListSubscriptionsUseCase(
      subscriptions,
      listTasks,
      findTaskChain,
      listPendingApprovals,
      listPendingQuestions,
    ),
  };
}
