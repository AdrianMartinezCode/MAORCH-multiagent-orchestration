import type {
  Subscriber,
  SubscriberState,
  Subscription,
  SubscriptionLevel,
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
    target: string,
    level: SubscriptionLevel,
    cursor: number,
  ): Subscription {
    const key = keyOf(who);
    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, { taskCursor: cursor, told: [] });
    }
    const subs = this.rows.get(key) ?? [];
    this.rows.set(key, subs);
    let sub = subs.find((s) => s.target === target);
    if (sub) sub.level = level;
    else {
      sub = { target, level, createdAt: new Date().toISOString() };
      subs.push(sub);
    }
    return { ...sub };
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
