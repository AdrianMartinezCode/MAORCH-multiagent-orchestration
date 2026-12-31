import type { Subscriber } from "../../domain/model/subscription.ts";

export class ListSubscriptionsQuery {
  constructor(readonly who: Subscriber) {}
}
