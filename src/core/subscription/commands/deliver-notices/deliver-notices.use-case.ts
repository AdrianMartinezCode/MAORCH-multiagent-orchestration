import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import {
  type Subscriber,
  Subscription,
} from "../../domain/model/subscription.ts";
import type { DeliverNoticesPort } from "../../ports/in/deliver-notices.port.ts";
import type { FindPendingNoticesPort } from "../../ports/in/find-pending-notices.port.ts";
import type { SubscriptionRepository } from "../../ports/out/subscription.repository.ts";
import { FindPendingNoticesQuery } from "../../queries/find-pending-notices/find-pending-notices.query.ts";
import type { DeliverNoticesCommand } from "./deliver-notices.command.ts";

/** A followed task that has ended is dropped once its last notice went out. */
export class DeliverNoticesUseCase implements DeliverNoticesPort {
  constructor(
    private readonly subscriptions: Pick<
      SubscriptionRepository,
      "list" | "advance" | "unsubscribe"
    >,
    private readonly findPendingNotices: FindPendingNoticesPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ who }: DeliverNoticesCommand): string[] {
    return this.unitOfWork.run(() => {
      const pending = this.findPendingNotices.execute(
        new FindPendingNoticesQuery(who),
      );
      if (!pending) return [];
      this.subscriptions.advance(who, pending.next);
      if (pending.complete) this.dropEnded(who);
      return pending.notices.map((n) => n.line);
    });
  }

  private dropEnded(who: Subscriber): void {
    for (const { target } of this.subscriptions.list(who)) {
      const id = Subscription.taskIdOf(target);
      if (id === null) continue;
      const [task] = this.findTaskChain.execute(new FindTaskChainQuery(id));
      if (!task || Task.isFinal(task.state)) {
        this.subscriptions.unsubscribe(who, target);
      }
    }
  }
}
