// What outside sessions follow, and how far each was told (ADR 0118).
import type Database from "better-sqlite3";
import type {
  Subscriber,
  SubscriberState,
  Subscription,
  SubscriptionLevel,
} from "../../../core/subscription/domain/model/subscription.ts";
import type { SubscriptionRepository } from "../../../core/subscription/ports/out/subscription.repository.ts";

type Row = { target: string; level: SubscriptionLevel; created_at: string };

export class SqliteSubscriptionRepository implements SubscriptionRepository {
  constructor(private readonly db: Database.Database) {}

  start(who: Subscriber, state: SubscriberState, createdAt: string): void {
    this.db
      .prepare(
        `INSERT INTO subscribers (caller, session, task_cursor, told_json, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (caller, session) DO UPDATE SET
           task_cursor = excluded.task_cursor, told_json = excluded.told_json`,
      )
      .run(
        who.caller,
        who.session,
        state.taskCursor,
        JSON.stringify(state.told),
        createdAt,
      );
  }

  save(who: Subscriber, { target, level, createdAt }: Subscription): void {
    this.db
      .prepare(
        `INSERT INTO subscriptions (caller, session, target, level, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (caller, session, target) DO UPDATE SET
           level = excluded.level, created_at = excluded.created_at`,
      )
      .run(who.caller, who.session, target, level, createdAt);
  }

  unsubscribe(who: Subscriber, target: string): boolean {
    return (
      this.db
        .prepare(
          "DELETE FROM subscriptions WHERE caller = ? AND session = ? AND target = ?",
        )
        .run(who.caller, who.session, target).changes > 0
    );
  }

  list(who: Subscriber): Subscription[] {
    return (
      this.db
        .prepare(
          "SELECT target, level, created_at FROM subscriptions WHERE caller = ? AND session = ? ORDER BY created_at, rowid",
        )
        .all(who.caller, who.session) as Row[]
    ).map((r) => ({
      target: r.target,
      level: r.level,
      createdAt: r.created_at,
    }));
  }

  state(who: Subscriber): SubscriberState | null {
    const row = this.db
      .prepare(
        "SELECT task_cursor, told_json FROM subscribers WHERE caller = ? AND session = ?",
      )
      .get(who.caller, who.session) as
      | { task_cursor: number; told_json: string }
      | undefined;
    if (!row) return null;
    return {
      taskCursor: row.task_cursor,
      told: JSON.parse(row.told_json) as string[],
    };
  }

  advance(who: Subscriber, state: SubscriberState): void {
    this.db
      .prepare(
        "UPDATE subscribers SET task_cursor = ?, told_json = ? WHERE caller = ? AND session = ?",
      )
      .run(
        state.taskCursor,
        JSON.stringify(state.told),
        who.caller,
        who.session,
      );
  }
}
