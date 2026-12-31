import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import type { ListTasksPort } from "../../../task/ports/in/list-tasks.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { ListTasksQuery } from "../../../task/queries/list-tasks/list-tasks.query.ts";
import { Notice } from "../../domain/model/notice.ts";
import {
  type Subscriber,
  Subscription,
} from "../../domain/model/subscription.ts";
import type { ListSubscriptionsPort } from "../../ports/in/list-subscriptions.port.ts";
import type { SubscriptionRepository } from "../../ports/out/subscription.repository.ts";
import type { ListSubscriptionsQuery } from "./list-subscriptions.query.ts";

export class ListSubscriptionsUseCase implements ListSubscriptionsPort {
  constructor(
    private readonly subscriptions: Pick<SubscriptionRepository, "list">,
    private readonly listTasks: ListTasksPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
  ) {}

  execute({ who }: ListSubscriptionsQuery) {
    const subscriptions = this.subscriptions.list(who);
    return { subscriptions, waiting: this.waitingNow(who, subscriptions) };
  }

  /** What waits on the session now, regardless of what it was told. */
  private waitingNow(who: Subscriber, subs: Subscription[]): string[] {
    if (subs.length === 0) return [];
    const covered = (taskId: string | null) =>
      taskId !== null &&
      Subscription.matching(
        who.caller,
        subs,
        this.findTaskChain.execute(new FindTaskChainQuery(taskId)),
      ).length > 0;
    const tasks = this.listTasks
      .execute(new ListTasksQuery(who.caller, true))
      .filter((t) => t.state === "input-required" && covered(t.id));
    const approvals = this.listPendingApprovals
      .execute(new ListPendingApprovalsQuery())
      .filter((a) => covered(Task.idOf(a.thread)));
    const questions = this.listPendingQuestions
      .execute(new ListPendingQuestionsQuery())
      .filter((q) => covered(Task.idOf(q.thread)));
    return [
      ...tasks.map(Notice.waitingTask),
      ...approvals.map(Notice.waitingApproval),
      ...questions.map(Notice.waitingQuestion),
    ];
  }
}
