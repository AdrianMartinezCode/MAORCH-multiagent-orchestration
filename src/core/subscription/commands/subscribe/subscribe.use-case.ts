import type { Clock } from "../../../../ports/clock.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { GetLatestCursorPort } from "../../../task/ports/in/get-latest-cursor.port.ts";
import { GetLatestCursorQuery } from "../../../task/queries/get-latest-cursor/get-latest-cursor.query.ts";
import {
  type Subscription as Followed,
  Subscription,
} from "../../domain/model/subscription.ts";
import type { CheckTargetPort } from "../../ports/in/check-target.port.ts";
import type { SubscribePort } from "../../ports/in/subscribe.port.ts";
import type { SubscriptionRepository } from "../../ports/out/subscription.repository.ts";
import { CheckTargetQuery } from "../../queries/check-target/check-target.query.ts";
import type { SubscribeCommand } from "./subscribe.command.ts";

export class SubscribeUseCase implements SubscribePort {
  constructor(
    private readonly subscriptions: Pick<SubscriptionRepository, "subscribe">,
    private readonly checkTarget: CheckTargetPort,
    private readonly getLatestCursor: GetLatestCursorPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ who, target, level, unchecked }: SubscribeCommand): Followed {
    return this.unitOfWork.run(() =>
      this.subscriptions.subscribe(
        who,
        Subscription.create({
          target: unchecked
            ? Subscription.normalizeTarget(target)
            : this.checkTarget.execute(
                new CheckTargetQuery(who.caller, target),
              ),
          level,
          at: new Date(this.clock.now()).toISOString(),
        }),
        this.getLatestCursor.execute(new GetLatestCursorQuery()),
      ),
    );
  }
}
