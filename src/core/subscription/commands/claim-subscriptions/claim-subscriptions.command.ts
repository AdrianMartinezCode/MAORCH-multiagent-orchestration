import type { Claim, Subscriber } from "../../domain/model/subscription.ts";

export class ClaimSubscriptionsCommand {
  constructor(
    readonly who: Subscriber,
    readonly claim: Claim,
  ) {}
}
