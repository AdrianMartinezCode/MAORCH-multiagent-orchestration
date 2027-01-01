// What outside sessions follow, and how far each was told (ADR 0118).

import type {
  Subscriber,
  SubscriberState,
  Subscription,
} from "../../domain/model/subscription.ts";

export interface SubscriptionRepository {
  /**
   * Adds the subscriber with `state`, or gives a known one that state and keeps
   * its `createdAt`.
   */
  start(who: Subscriber, state: SubscriberState, createdAt: string): void;
  /** Adds the subscription, or replaces the one of that target. */
  save(who: Subscriber, subscription: Subscription): void;
  /** Whether there was such a subscription. */
  unsubscribe(who: Subscriber, target: string): boolean;
  /** Oldest first. */
  list(who: Subscriber): Subscription[];
  /** null for a session that never subscribed. */
  state(who: Subscriber): SubscriberState | null;
  /** Records what was delivered. */
  advance(who: Subscriber, state: SubscriberState): void;
}
