import { CheckAgentExistsUseCase } from "../../../src/core/agent/queries/check-agent-exists/check-agent-exists.use-case.ts";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { ClaimSubscriptionsUseCase } from "../../../src/core/subscription/commands/claim-subscriptions/claim-subscriptions.use-case.ts";
import { DeliverNoticesUseCase } from "../../../src/core/subscription/commands/deliver-notices/deliver-notices.use-case.ts";
import { SubscribeUseCase } from "../../../src/core/subscription/commands/subscribe/subscribe.use-case.ts";
import { UnsubscribeUseCase } from "../../../src/core/subscription/commands/unsubscribe/unsubscribe.use-case.ts";
import { WaitForNoticesUseCase } from "../../../src/core/subscription/commands/wait-for-notices/wait-for-notices.use-case.ts";
import {
  type Subscriber,
  Subscription,
  type SubscriptionLevel,
} from "../../../src/core/subscription/domain/model/subscription.ts";
import { CheckTargetUseCase } from "../../../src/core/subscription/queries/check-target/check-target.use-case.ts";
import { FindPendingNoticesUseCase } from "../../../src/core/subscription/queries/find-pending-notices/find-pending-notices.use-case.ts";
import { ListSubscriptionsUseCase } from "../../../src/core/subscription/queries/list-subscriptions/list-subscriptions.use-case.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { FindTaskChainUseCase } from "../../../src/core/task/queries/find-task-chain/find-task-chain.use-case.ts";
import { GetLatestCursorUseCase } from "../../../src/core/task/queries/get-latest-cursor/get-latest-cursor.use-case.ts";
import { ListTasksUseCase } from "../../../src/core/task/queries/list-tasks/list-tasks.use-case.ts";
import { ReadEventsSinceUseCase } from "../../../src/core/task/queries/read-events-since/read-events-since.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";
import { InMemoryApprovalRepository } from "../fakes/in-memory-approval.repository.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { InMemorySubscriptionRepository } from "../fakes/in-memory-subscription.repository.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

export const who: Subscriber = { caller: "external:term", session: "s1" };
/** The subscriber of the same caller's sessions that send no session id. */
export const shared: Subscriber = { caller: "external:term", session: "" };

/** Runs `onSleep` after each sleep, for what happens while someone waits. */
class SteppingClock extends FakeClock {
  onSleep = () => {};

  override async sleep(ms: number): Promise<void> {
    this.time += ms;
    this.onSleep();
  }
}

/**
 * Logs each call made on `inner` as `name.method`; what `inner` calls on
 * itself is not logged.
 */
function counted<T extends object>(name: string, inner: T, log: string[]): T {
  return new Proxy(inner, {
    get(target, prop) {
      const value = Reflect.get(target, prop);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        log.push(`${name}.${String(prop)}`);
        return Reflect.apply(value, target, args);
      };
    },
  });
}

export function world({
  hints = [],
  trusted = false,
}: {
  hints?: string[];
  trusted?: boolean;
} = {}) {
  /** The calls the use cases made on the repositories. */
  const calls: string[] = [];
  const tasks = new InMemoryTaskRepository();
  const approvals = new InMemoryApprovalRepository();
  const questions = new InMemoryQuestionRepository();
  const subscriptions = new InMemorySubscriptionRepository();
  const clock = new SteppingClock();
  const unitOfWork = new ImmediateUnitOfWork();

  const taskCalls = counted("tasks", tasks, calls);
  const subs = counted("subscriptions", subscriptions, calls);
  const findTaskChain = new FindTaskChainUseCase(taskCalls);
  const readEventsSince = new ReadEventsSinceUseCase(taskCalls);
  const getLatestCursor = new GetLatestCursorUseCase(taskCalls);
  const listPendingApprovals = new ListPendingApprovalsUseCase(
    counted("approvals", approvals, calls),
  );
  const listPendingQuestions = new ListPendingQuestionsUseCase(
    counted("questions", questions, calls),
  );
  const checkTarget = new CheckTargetUseCase(
    findTaskChain,
    new CheckAgentExistsUseCase(
      new InMemoryAgentRepository([{ id: "worker", spec: null }]),
    ),
  );
  const findPendingNotices = new FindPendingNoticesUseCase(
    subs,
    readEventsSince,
    findTaskChain,
    listPendingApprovals,
    listPendingQuestions,
    { execute: () => trusted },
    { hints: () => hints },
  );
  const deliverNotices = new DeliverNoticesUseCase(
    subs,
    findPendingNotices,
    findTaskChain,
    unitOfWork,
  );

  return {
    calls,
    tasks,
    approvals,
    questions,
    subscriptions,
    clock,
    checkTarget,
    findPendingNotices,
    deliverNotices,
    subscribe: new SubscribeUseCase(
      subs,
      checkTarget,
      getLatestCursor,
      unitOfWork,
      clock,
    ),
    unsubscribe: new UnsubscribeUseCase(subs, checkTarget),
    claimSubscriptions: new ClaimSubscriptionsUseCase(
      subs,
      checkTarget,
      findTaskChain,
      getLatestCursor,
      unitOfWork,
      clock,
    ),
    waitForNotices: new WaitForNoticesUseCase(
      findPendingNotices,
      deliverNotices,
      clock,
    ),
    listSubscriptions: new ListSubscriptionsUseCase(
      subs,
      new ListTasksUseCase(taskCalls),
      findTaskChain,
      listPendingApprovals,
      listPendingQuestions,
    ),

    /** A task the caller asked for, unless `over` says otherwise. */
    task: (id: string, over: Partial<Task> = {}) =>
      tasks.seed(aTask({ id, requestedBy: who.caller, ...over })),
    /** Records a `task.state` event. */
    event: (id: string, state: Task["state"], data: object = {}) =>
      tasks.append(id, "task.state", { state, ...data }),
    /** Subscribes without the use case, at the latest event. */
    follow: (
      target: string,
      level: SubscriptionLevel = "actionable",
      as: Subscriber = who,
    ) => {
      const at = new Date(clock.time).toISOString();
      if (!subscriptions.state(as)) {
        const state = { taskCursor: tasks.latestCursor(), told: [] };
        subscriptions.start(as, state, at);
      }
      const asked = Subscription.create({ target, level, at });
      const kept = Subscription.repeated(subscriptions.list(as), asked);
      subscriptions.save(as, kept);
      return kept;
    },
    followed: (as: Subscriber = who) =>
      subscriptions.list(as).map((s) => s.target),
    /** More events of other tasks than one check looks at. */
    backlog: () => {
      for (let i = 0; i <= 2000; i++) {
        tasks.append(`t_other${i}`, "task.state", { state: "working" });
      }
    },
  };
}
