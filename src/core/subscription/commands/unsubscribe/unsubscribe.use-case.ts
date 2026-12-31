import type { CheckTargetPort } from "../../ports/in/check-target.port.ts";
import type { UnsubscribePort } from "../../ports/in/unsubscribe.port.ts";
import type { SubscriptionRepository } from "../../ports/out/subscription.repository.ts";
import { CheckTargetQuery } from "../../queries/check-target/check-target.query.ts";
import type { UnsubscribeCommand } from "./unsubscribe.command.ts";

export class UnsubscribeUseCase implements UnsubscribePort {
  constructor(
    private readonly subscriptions: Pick<SubscriptionRepository, "unsubscribe">,
    private readonly checkTarget: CheckTargetPort,
  ) {}

  execute({ who, target }: UnsubscribeCommand): boolean {
    return this.subscriptions.unsubscribe(
      who,
      this.checkTarget.execute(new CheckTargetQuery(who.caller, target)),
    );
  }
}
