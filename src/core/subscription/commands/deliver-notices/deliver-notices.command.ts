import type { Subscriber } from "../../domain/model/subscription.ts";

export class DeliverNoticesCommand {
  constructor(readonly who: Subscriber) {}
}
