import type {
  Subscriber,
  SubscriberState,
  Subscription,
} from "../../../src/core/subscription/domain/model/subscription.ts";
import type { SubscriptionRepository } from "../../../src/core/subscription/ports/out/subscription.repository.ts";

const keyOf = (who: Subscriber) => JSON.stringify([who.caller, who.session]);

/** Behaves as `SqliteSubscriptionRepository`: see test/subscription-repository.contract.test.ts. */
export class InMemorySubscriptionRepository implements SubscriptionRepository {
  private readonly subscribers = new Map<string, SubscriberState>();
  /** In insertion order, SQLite's rowid. */
  private readonly rows = new Map<string, Subscription[]>();

  start(who: Subscriber, state: SubscriberState, _createdAt: string): void {
    this.subscribers.set(keyOf(who), structuredClone(state));
  }

  save(who: Subscriber, subscription: Subscription): void {
    const key = keyOf(who);
    const subs = this.rows.get(key) ?? [];
    this.rows.set(key, subs);
    const at = subs.findIndex((s) => s.target === subscription.target);
    if (at < 0) subs.push({ ...subscription });
    else subs[at] = { ...subscription };
  }

  unsubscribe(who: Subscriber, target: string): boolean {
    const subs = this.rows.get(keyOf(who)) ?? [];
    const at = subs.findIndex((s) => s.target === target);
    if (at < 0) return false;
    subs.splice(at, 1);
    return true;
  }

  list(who: Subscriber): Subscription[] {
    return (this.rows.get(keyOf(who)) ?? [])
      .map((s) => ({ ...s }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  state(who: Subscriber): SubscriberState | null {
    const state = this.subscribers.get(keyOf(who));
    return state ? structuredClone(state) : null;
  }

  advance(who: Subscriber, state: SubscriberState): void {
    const key = keyOf(who);
    if (this.subscribers.has(key)) {
      this.subscribers.set(key, structuredClone(state));
    }
  }
}
