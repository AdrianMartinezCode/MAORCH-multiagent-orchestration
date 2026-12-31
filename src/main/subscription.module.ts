// The subscription's use cases (ADR 0206), built by hand over one store.

import { RegistryNoticeHintReader } from "../adapters/out/registry/registry-notice-hint.reader.ts";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { CheckAgentExistsPort } from "../core/agent/ports/in/check-agent-exists.port.ts";
import { ListPendingApprovalsUseCase } from "../core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { ListPendingQuestionsUseCase } from "../core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { ClaimSubscriptionsUseCase } from "../core/subscription/commands/claim-subscriptions/claim-subscriptions.use-case.ts";
import { CreateFollowedTaskUseCase } from "../core/subscription/commands/create-followed-task/create-followed-task.use-case.ts";
import { DeliverNoticesUseCase } from "../core/subscription/commands/deliver-notices/deliver-notices.use-case.ts";
import { SubscribeUseCase } from "../core/subscription/commands/subscribe/subscribe.use-case.ts";
import { UnsubscribeUseCase } from "../core/subscription/commands/unsubscribe/unsubscribe.use-case.ts";
import { WaitForNoticesUseCase } from "../core/subscription/commands/wait-for-notices/wait-for-notices.use-case.ts";
import { CheckTargetUseCase } from "../core/subscription/queries/check-target/check-target.use-case.ts";
import { FindPendingNoticesUseCase } from "../core/subscription/queries/find-pending-notices/find-pending-notices.use-case.ts";
import { ListSubscriptionsUseCase } from "../core/subscription/queries/list-subscriptions/list-subscriptions.use-case.ts";
import type { CreateTaskPort } from "../core/task/ports/in/create-task.port.ts";
import { FindTaskChainUseCase } from "../core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { GetLatestCursorUseCase } from "../core/task/queries/get-latest-cursor/get-latest-cursor.use-case.ts";
import { ListTasksUseCase } from "../core/task/queries/list-tasks/list-tasks.use-case.ts";
import { ReadEventsSinceUseCase } from "../core/task/queries/read-events-since/read-events-since.use-case.ts";
import type { FeatureSubscriptions } from "../features/feature-deps.ts";
import type { Clock } from "../ports/clock.ts";
import type { Store } from "../ports/store/store.ts";

export function subscriptionModule({
  store,
  clock,
  checkAgentExists,
  createTask,
}: {
  store: Pick<Store, "subscriptions" | "tasks" | "approvals" | "questions"> &
    ConstructorParameters<typeof SqliteUnitOfWork>[0];
  clock: Clock;
  /** From `agentModule`: a followed agent must exist. */
  checkAgentExists: CheckAgentExistsPort;
  /** From `taskModule`, so it is built first. */
  createTask: CreateTaskPort;
}): FeatureSubscriptions {
  const { subscriptions, tasks, approvals, questions } = store;
  const unitOfWork = new SqliteUnitOfWork(store);
  const findTaskChain = new FindTaskChainUseCase(tasks);
  const getLatestCursor = new GetLatestCursorUseCase(tasks);
  const listPendingApprovals = new ListPendingApprovalsUseCase(approvals);
  const listPendingQuestions = new ListPendingQuestionsUseCase(questions);
  const checkTarget = new CheckTargetUseCase(findTaskChain, checkAgentExists);
  const findPendingNotices = new FindPendingNoticesUseCase(
    subscriptions,
    new ReadEventsSinceUseCase(tasks),
    findTaskChain,
    listPendingApprovals,
    listPendingQuestions,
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
      new ListTasksUseCase(tasks),
      findTaskChain,
      listPendingApprovals,
      listPendingQuestions,
    ),
  };
}
