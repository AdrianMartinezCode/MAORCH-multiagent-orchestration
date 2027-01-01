// What outside sessions follow, and how far each was told (ADR 0118).

import type {
  Subscriber,
  SubscriberState,
  Subscription,
} from "../../domain/model/subscription.ts";

export interface SubscriptionRepository {
  /**
   * Adds the subscription and returns it as stored. One for a target already
   * followed takes the new level and keeps its first `createdAt`. A new
   * subscriber starts at `cursor` (the store's latest task event), so it hears
   * only what comes next.
   */
  subscribe(
    who: Subscriber,
    subscription: Subscription,
    cursor: number,
  ): Subscription;
  /** Whether there was such a subscription. */
  unsubscribe(who: Subscriber, target: string): boolean;
  /** Oldest first. */
  list(who: Subscriber): Subscription[];
  /** null for a session that never subscribed. */
  state(who: Subscriber): SubscriberState | null;
  /** Records what was delivered. */
  advance(who: Subscriber, state: SubscriberState): void;
}
