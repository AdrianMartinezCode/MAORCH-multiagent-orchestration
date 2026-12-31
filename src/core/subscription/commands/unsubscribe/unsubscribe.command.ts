import type { Subscriber } from "../../domain/model/subscription.ts";

export class UnsubscribeCommand {
  constructor(
    readonly who: Subscriber,
    /** As given. */
    readonly target: string,
  ) {}
}
