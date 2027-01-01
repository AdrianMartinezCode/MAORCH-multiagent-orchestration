import type { Subscriber } from "../../domain/model/subscription.ts";

export class FindPendingNoticesQuery {
  constructor(readonly who: Subscriber) {}
}
