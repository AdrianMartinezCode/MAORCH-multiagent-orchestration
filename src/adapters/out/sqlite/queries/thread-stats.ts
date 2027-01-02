// What a thread's list row shows beyond its messages: cost, budget, who is
// working, what waits on the human and whether it failed (ui redesign, step 3).
import type Database from "better-sqlite3";
import {
  combinedCost,
  type FailedMessage,
  type FinishedMessage,
  type ThreadStats,
  threadFailed,
  threadStopped,
} from "../../../../core/message/domain/model/thread.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";

const marks = (ids: readonly string[]) => ids.map(() => "?").join(", ");

/** What the domain decides `failed` and `cancelled` from, and what costs add up. */
type Collected = Omit<ThreadStats, "failed" | "cancelled" | "costUsd"> & {
  failed: boolean;
  turnCost: number;
  taskCost: number;
  taskStates: Task["state"][];
  failures: FailedMessage[];
  finished: FinishedMessage[];
};

const failedRows = (db: Database.Database, ids: readonly string[]) =>
  db
    .prepare(
      `SELECT thread, seq, to_agent AS "to", last_error AS lastError,
              updated_at AS updatedAt
       FROM messages
       WHERE thread IN (${marks(ids)}) AND status = 'failed'`,
    )
    .all(...ids) as (FailedMessage & { thread: string })[];

/**
 * The done messages that can clear a failed one: those after the first failure
 * of their thread. A thread with no failure gives none. `CROSS JOIN` keeps the
 * order, so each thread is read through its index.
 */
const finishedRows = (db: Database.Database, ids: readonly string[]) =>
  db
    .prepare(
      `SELECT d.thread, d.seq, d.to_agent AS "to", d.created_at AS createdAt
       FROM (SELECT thread, min(seq) AS seq FROM messages
             WHERE thread IN (${marks(ids)}) AND status = 'failed'
             GROUP BY thread) f
       CROSS JOIN messages d ON d.thread = f.thread AND d.seq > f.seq
       WHERE d.status = 'done'`,
    )
    .all(...ids) as (FinishedMessage & { thread: string })[];

function turnRows(db: Database.Database, ids: readonly string[]) {
  return db
    .prepare(
      `SELECT m.thread, t.agent, t.metrics_json FROM turns t
       JOIN messages m ON m.id = t.message_id
       WHERE m.thread IN (${marks(ids)})
       ORDER BY t.created_at, m.seq`,
    )
    .all(...ids) as {
    thread: string;
    agent: string;
    metrics_json: string | null;
  }[];
}

/** Stats for each thread id; every id gets an entry. */
export function threadStats(
  db: Database.Database,
  ids: readonly string[],
): Map<string, ThreadStats> {
  const out = new Map<string, ThreadStats>();
  if (ids.length === 0) return out;
  const stats = new Map<string, Collected>();
  for (const id of ids) {
    stats.set(id, {
      activeAgents: [],
      needsYou: 0,
      failed: false,
      turnCost: 0,
      taskCost: 0,
      taskStates: [],
      failures: [],
      finished: [],
    });
  }
  const at = (thread: string) => stats.get(thread);

  for (const r of turnRows(db, ids)) {
    const s = at(r.thread);
    if (!s) continue;
    s.lastAgent = r.agent;
    if (r.metrics_json) {
      const cost = (JSON.parse(r.metrics_json) as { costUsd?: number }).costUsd;
      if (typeof cost === "number") s.turnCost += cost;
    }
  }

  const tasks = db
    .prepare(
      `SELECT thread, state, cost_usd, budget_usd FROM tasks
       WHERE thread IN (${marks(ids)})`,
    )
    .all(...ids) as {
    thread: string;
    state: Task["state"];
    cost_usd: number;
    budget_usd: number | null;
  }[];
  for (const k of tasks) {
    const s = at(k.thread);
    if (!s) continue;
    s.taskCost += k.cost_usd;
    if (k.budget_usd !== null) s.budgetUsd = (s.budgetUsd ?? 0) + k.budget_usd;
    s.taskStates.push(k.state);
  }

  const active = db
    .prepare(
      `SELECT thread, to_agent FROM messages
       WHERE thread IN (${marks(ids)}) AND status IN ('queued', 'claimed')
         AND to_agent <> 'human' AND to_agent NOT LIKE 'external:%'
       ORDER BY seq`,
    )
    .all(...ids) as { thread: string; to_agent: string }[];
  for (const r of active) {
    const s = at(r.thread);
    if (s && !s.activeAgents.includes(r.to_agent)) {
      s.activeAgents.push(r.to_agent);
    }
  }

  const waiting = db
    .prepare(
      `SELECT thread, count(*) AS n FROM (
         SELECT thread FROM questions WHERE status = 'pending'
         UNION ALL
         SELECT thread FROM approvals WHERE status = 'pending'
       ) WHERE thread IN (${marks(ids)}) GROUP BY thread`,
    )
    .all(...ids) as { thread: string; n: number }[];
  for (const r of waiting) {
    const s = at(r.thread);
    if (s) s.needsYou = r.n;
  }

  for (const { thread, ...message } of failedRows(db, ids)) {
    at(thread)?.failures.push(message);
  }
  for (const { thread, ...message } of finishedRows(db, ids)) {
    at(thread)?.finished.push(message);
  }

  for (const [id, s] of stats) {
    const { turnCost, taskCost, taskStates, failures, finished, ...rest } = s;
    const cost = combinedCost(turnCost, taskCost);
    out.set(id, {
      ...rest,
      failed: threadFailed(taskStates, failures, finished),
      ...(threadStopped(failures, finished) && { cancelled: true }),
      ...(cost > 0 && { costUsd: cost }),
    });
  }
  return out;
}
