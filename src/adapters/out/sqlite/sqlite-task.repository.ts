// Tasks with A2A states and their stored event log (ADR 0064).
import type Database from "better-sqlite3";
import type { Effort } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Caller } from "../../../core/shared/caller.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import type {
  TaskEvent,
  TaskEventType,
} from "../../../core/task/domain/model/task-event.ts";
import type { TaskState } from "../../../core/task/domain/model/task-state.ts";
import { FINAL_STATES } from "../../../core/task/domain/model/task-state.ts";
import { WORKFLOW_PREFIX } from "../../../core/task/domain/model/workflow-title.ts";
import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";
import { now } from "./rows.ts";

type TaskRow = {
  id: string;
  agent: string;
  requested_by: string;
  parent_task_id: string | null;
  thread: string;
  reply_thread: string | null;
  cause: string | null;
  input: string;
  state: TaskState;
  result: string | null;
  error: string | null;
  budget_usd: number | null;
  requested_budget_usd: number | null;
  workspace: string | null;
  team: string | null;
  effort: Effort | null;
  notifies_caller: 0 | 1;
  tainted: 0 | 1;
  cost_usd: number;
  created_at: string;
  updated_at: string;
};

type EventRow = {
  task_id: string;
  seq: number;
  type: TaskEventType;
  data_json: string;
  created_at: string;
};

const toTask = (r: TaskRow): Task => ({
  id: r.id,
  agent: r.agent,
  requestedBy: r.requested_by as Caller,
  ...(r.parent_task_id !== null && { parentTaskId: r.parent_task_id }),
  thread: r.thread,
  ...(r.reply_thread !== null && { replyThread: r.reply_thread }),
  ...(r.cause !== null && { cause: r.cause }),
  input: r.input,
  state: r.state,
  ...(r.result !== null && { result: r.result }),
  ...(r.error !== null && { error: r.error }),
  ...(r.budget_usd !== null && { budgetUsd: r.budget_usd }),
  ...(r.requested_budget_usd !== null && {
    requestedBudgetUsd: r.requested_budget_usd,
  }),
  ...(r.workspace !== null && { workspace: r.workspace }),
  ...(r.team !== null && { team: r.team }),
  ...(r.effort !== null && { effort: r.effort }),
  ...(r.notifies_caller === 0 && { notifiesCaller: false }),
  ...(r.tainted === 1 && { tainted: true }),
  costUsd: r.cost_usd,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toRow = (t: Task): TaskRow => ({
  id: t.id,
  agent: t.agent,
  requested_by: t.requestedBy,
  parent_task_id: t.parentTaskId ?? null,
  thread: t.thread,
  reply_thread: t.replyThread ?? null,
  cause: t.cause ?? null,
  input: t.input,
  state: t.state,
  result: t.result ?? null,
  error: t.error ?? null,
  budget_usd: t.budgetUsd ?? null,
  requested_budget_usd: t.requestedBudgetUsd ?? null,
  workspace: t.workspace ?? null,
  team: t.team ?? null,
  effort: t.effort ?? null,
  notifies_caller: t.notifiesCaller === false ? 0 : 1,
  tainted: t.tainted ? 1 : 0,
  cost_usd: t.costUsd,
  created_at: t.createdAt,
  updated_at: t.updatedAt,
});

const toEvent = (r: EventRow): TaskEvent => ({
  taskId: r.task_id,
  seq: r.seq,
  type: r.type,
  data: JSON.parse(r.data_json),
  at: r.created_at,
});

/** Guards against a corrupt parent loop when walking the chain. */
const MAX_CHAIN = 64;
export class SqliteTaskRepository implements TaskRepository {
  constructor(private readonly db: Database.Database) {}

  add(task: Task): void {
    this.db
      .prepare(
        `INSERT INTO tasks (id, agent, requested_by, parent_task_id, thread, reply_thread,
                            cause, input, state, result, error, budget_usd, workspace, team,
                            effort, notifies_caller, requested_budget_usd, tainted,
                            cost_usd, created_at, updated_at)
         VALUES (@id, @agent, @requested_by, @parent_task_id, @thread, @reply_thread,
                 @cause, @input, @state, @result, @error, @budget_usd, @workspace, @team,
                 @effort, @notifies_caller, @requested_budget_usd, @tainted,
                 @cost_usd, @created_at, @updated_at)`,
      )
      .run(toRow(task));
  }

  save(task: Task): void {
    this.db
      .prepare(
        `UPDATE tasks SET agent = @agent, requested_by = @requested_by,
           parent_task_id = @parent_task_id, thread = @thread, reply_thread = @reply_thread,
           cause = @cause, input = @input, state = @state, result = @result, error = @error,
           budget_usd = @budget_usd, workspace = @workspace, team = @team,
           effort = @effort, notifies_caller = @notifies_caller,
           requested_budget_usd = @requested_budget_usd,
           tainted = MAX(tainted, @tainted),
           cost_usd = @cost_usd, created_at = @created_at, updated_at = @updated_at
         WHERE id = @id`,
      )
      .run(toRow(task));
  }

  get(id: string): Task | null {
    const row = this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as
      | TaskRow
      | undefined;
    return row ? toTask(row) : null;
  }

  ofThread(thread: string): Task | null {
    const id = Task.idOf(thread);
    return id ? this.get(id) : null;
  }

  list(
    opts: {
      limit?: number;
      requestedBy?: Caller;
      allUnfinished?: boolean;
    } = {},
  ): Task[] {
    const by = opts.requestedBy === undefined ? [] : [opts.requestedBy];
    const mine = by.length > 0 ? "requested_by = ?" : "1";
    const newest = "ORDER BY created_at DESC, rowid DESC";
    const limit = opts.limit ?? 100;
    const final = FINAL_STATES.map(() => "?").join(", ");
    const rows = (
      opts.allUnfinished
        ? this.db
            .prepare(
              `SELECT * FROM tasks WHERE ${mine} AND (state NOT IN (${final})
                 OR rowid IN (SELECT rowid FROM tasks
                   WHERE ${mine} AND state IN (${final}) ${newest} LIMIT ?))
               ${newest}`,
            )
            .all(...by, ...FINAL_STATES, ...by, ...FINAL_STATES, limit)
        : this.db
            .prepare(`SELECT * FROM tasks WHERE ${mine} ${newest} LIMIT ?`)
            .all(...by, limit)
    ) as TaskRow[];
    return rows.map(toTask);
  }

  addCost(id: string, usd: number): void {
    this.db
      .prepare(
        "UPDATE tasks SET cost_usd = cost_usd + ?, updated_at = ? WHERE id = ?",
      )
      .run(usd, now(), id);
  }

  append(
    taskId: string,
    type: TaskEventType,
    data: Record<string, unknown> = {},
  ): TaskEvent {
    return this.db
      .transaction(() => {
        const { next } = this.db
          .prepare(
            "SELECT coalesce(max(seq), 0) + 1 AS next FROM task_events WHERE task_id = ?",
          )
          .get(taskId) as { next: number };
        const at = now();
        this.db
          .prepare(
            `INSERT INTO task_events (task_id, seq, type, data_json, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          )
          .run(taskId, next, type, JSON.stringify(data), at);
        return { taskId, seq: next, type, data, at };
      })
      .immediate();
  }

  events(taskId: string, afterSeq = 0, limit = 200): TaskEvent[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM task_events WHERE task_id = ? AND seq > ?
         ORDER BY seq LIMIT ?`,
      )
      .all(taskId, afterSeq, limit) as EventRow[];
    return rows.map(toEvent);
  }

  eventsOfType(taskId: string, type: TaskEventType): TaskEvent[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM task_events WHERE task_id = ? AND type = ? ORDER BY seq",
      )
      .all(taskId, type) as EventRow[];
    return rows.map(toEvent);
  }

  openCount(requestedBy: Caller): number {
    const marks = FINAL_STATES.map(() => "?").join(", ");
    const row = this.db
      .prepare(
        `SELECT count(*) AS n FROM tasks
         WHERE requested_by = ? AND state NOT IN (${marks})`,
      )
      .get(requestedBy, ...FINAL_STATES) as { n: number };
    return row.n;
  }

  chain(id: string): Task[] {
    const out: Task[] = [];
    let next: string | undefined = id;
    while (next !== undefined && out.length < MAX_CHAIN) {
      const task = this.get(next);
      if (!task) break;
      out.push(task);
      next = task.parentTaskId;
    }
    return out;
  }

  children(id: string): Task[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM tasks WHERE parent_task_id = ? ORDER BY created_at, rowid",
        )
        .all(id) as TaskRow[]
    ).map(toTask);
  }

  openedFrom(thread: string): Task[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM tasks WHERE reply_thread = ? AND requested_by = 'human'
           ORDER BY created_at, rowid`,
        )
        .all(thread) as TaskRow[]
    ).map(toTask);
  }

  workflowTasks(): Task[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM tasks WHERE substr(input, 1, length(@prefix)) = @prefix
           ORDER BY created_at DESC, rowid DESC`,
        )
        .all({ prefix: WORKFLOW_PREFIX }) as TaskRow[]
    ).map(toTask);
  }

  eventsSince(cursor: number, limit = 200): (TaskEvent & { cursor: number })[] {
    const rows = this.db
      .prepare(
        "SELECT rowid AS cursor, * FROM task_events WHERE rowid > ? ORDER BY rowid LIMIT ?",
      )
      .all(cursor, limit) as (EventRow & { cursor: number })[];
    return rows.map((r) => ({ ...toEvent(r), cursor: r.cursor }));
  }

  latestCursor(): number {
    return (
      this.db
        .prepare("SELECT coalesce(max(rowid), 0) AS n FROM task_events")
        .get() as { n: number }
    ).n;
  }
}
