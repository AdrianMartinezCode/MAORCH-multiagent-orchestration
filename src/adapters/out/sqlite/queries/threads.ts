import type Database from "better-sqlite3";
import {
  type ThreadStats,
  type ThreadSummary,
  type ThreadTurnMetrics,
  threadTitle,
} from "../../../../core/message/domain/model/thread.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { TurnMetrics } from "../../../../core/turn/domain/model/turn-metrics.ts";
import { threadStats } from "./thread-stats.ts";

/**
 * True when the thread holds a message from an outside source (ADR 0039), or is
 * that of a task marked as tainted.
 */
export function threadTainted(db: Database.Database, thread: string): boolean {
  return (
    db
      .prepare(
        `SELECT 1 FROM messages WHERE thread = @thread AND from_agent LIKE 'source:%'
         UNION ALL
         SELECT 1 FROM tasks WHERE id = @task AND tainted = 1
         LIMIT 1`,
      )
      .get({ thread, task: Task.idOf(thread) }) !== undefined
  );
}

/** Committed turns whose trigger message is in `thread` (ADR 0035). */
export function threadTurns(db: Database.Database, thread: string): number {
  const row = db
    .prepare(
      `SELECT count(*) AS n FROM turns t
       JOIN messages m ON m.id = t.message_id
       WHERE m.thread = ?`,
    )
    .get(thread) as { n: number };
  return row.n;
}

/** Threads, most recently active first. */
export function listThreads(
  db: Database.Database,
  limit = 100,
): ThreadSummary[] {
  const rows = db
    .prepare(
      `SELECT m.thread AS id, f.from_agent AS root, f.body AS body,
              k.input AS taskInput,
              count(*) AS messages, max(m.created_at) AS lastAt,
              sum(m.status IN ('queued', 'claimed')) AS active
       FROM messages m
       JOIN messages f ON f.seq = (SELECT min(seq) FROM messages WHERE thread = m.thread)
       LEFT JOIN tasks k ON k.thread = m.thread
       GROUP BY m.thread
       ORDER BY max(m.seq) DESC
       LIMIT ?`,
    )
    .all(limit) as (Omit<ThreadSummary, "title" | keyof ThreadStats> & {
    body: string;
    taskInput: string | null;
  })[];
  const stats = threadStats(
    db,
    rows.map((r) => r.id),
  );
  return rows.map(({ body, taskInput, ...t }) => ({
    ...t,
    ...(stats.get(t.id) as ThreadStats),
    title: threadTitle(body, taskInput),
  }));
}

export function threadTurnMetrics(
  db: Database.Database,
  thread: string,
): ThreadTurnMetrics[] {
  const rows = db
    .prepare(
      `SELECT t.agent, t.created_at AS at, t.metrics_json
       FROM turns t JOIN messages m ON m.id = t.message_id
       WHERE m.thread = ? ORDER BY t.created_at, m.seq`,
    )
    .all(thread) as {
    agent: string;
    at: string;
    metrics_json: string | null;
  }[];
  return rows.map((r) => ({
    agent: r.agent,
    at: r.at,
    ...(r.metrics_json && {
      metrics: JSON.parse(r.metrics_json) as TurnMetrics,
    }),
  }));
}
