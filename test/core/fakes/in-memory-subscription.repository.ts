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

  subscribe(
    who: Subscriber,
    subscription: Subscription,
    cursor: number,
  ): Subscription {
    const key = keyOf(who);
    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, { taskCursor: cursor, told: [] });
    }
    const subs = this.rows.get(key) ?? [];
    this.rows.set(key, subs);
    const at = subs.findIndex((s) => s.target === subscription.target);
    const known = subs[at];
    const stored = known
      ? { ...known, level: subscription.level }
      : { ...subscription };
    if (known) subs[at] = stored;
    else subs.push(stored);
    return { ...stored };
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
