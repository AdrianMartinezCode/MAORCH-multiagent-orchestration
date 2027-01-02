// The place of many tasks in the runs, in three queries however many there are.
import type Database from "better-sqlite3";
import type {
  TaskPlace,
  TaskRunRef,
  ThreadOwnerTask,
} from "../../../../../core/task/domain/model/task-place.ts";
import type { TaskPlaceReader } from "../../../../../core/task/ports/out/task-place.reader.ts";

type StepRow = {
  task_id: string;
  run_id: string;
  name: string;
  nested: number;
  node: string;
  execution: number;
  item: number | null;
  outcome: string | null;
};

const ASKED = "(SELECT value FROM json_each(?))";

const STEPS = `
SELECT a.task_id, a.run_id, s.name, r.parent_run IS NOT NULL AS nested,
       a.node, a.execution, a.item, a.outcome
  FROM workflow_run_attempts a
  JOIN workflow_runs r ON r.id = a.run_id
  JOIN workflow_shapes s ON s.id = r.shape_id
 WHERE a.task_id IN ${ASKED}`;

const ABOVE = `
WITH RECURSIVE up (task, run, depth) AS (
  SELECT a.task_id, r.parent_run, 1
    FROM workflow_run_attempts a
    JOIN workflow_runs r ON r.id = a.run_id
   WHERE a.task_id IN ${ASKED} AND r.parent_run IS NOT NULL
  UNION ALL
  SELECT up.task, r.parent_run, up.depth + 1
    FROM up JOIN workflow_runs r ON r.id = up.run
   WHERE r.parent_run IS NOT NULL
)
SELECT up.task, s.name
  FROM up
  JOIN workflow_runs r ON r.id = up.run
  JOIN workflow_shapes s ON s.id = r.shape_id
 ORDER BY up.task, up.depth`;

const OWNED = `
SELECT r.owner_task AS task, r.id AS run, s.name AS shape
  FROM workflow_runs r
  JOIN workflow_shapes s ON s.id = r.shape_id
 WHERE r.owner_task IN ${ASKED}
 ORDER BY r.parent_run IS NOT NULL, r.started_at DESC, r.rowid DESC`;

// Oldest first, so the newest of a thread is the one a map keeps.
const OWNERS = `
SELECT t.thread, t.id AS task, t.created_at AS createdAt
  FROM tasks t
 WHERE t.thread IN ${ASKED}
   AND EXISTS (SELECT 1 FROM workflow_runs r WHERE r.owner_task = t.id)
 ORDER BY t.created_at, t.rowid`;

export class SqliteTaskPlaceReader implements TaskPlaceReader {
  constructor(private readonly db: Database.Database) {}

  placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace> {
    const places = new Map<string, TaskPlace>();
    if (tasks.length === 0 || !this.hasRuns()) return places;
    const asked = JSON.stringify(tasks);

    const owned = new Map<string, [TaskRunRef, ...TaskRunRef[]]>();
    for (const { task, run, shape } of this.rows<TaskRunRef & { task: string }>(
      OWNED,
      asked,
    )) {
      const runs = owned.get(task);
      if (runs) runs.push({ run, shape });
      else owned.set(task, [{ run, shape }]);
    }
    for (const [task, runs] of owned) {
      places.set(task, { kind: "owner", runs });
    }

    const steps = this.rows<StepRow>(STEPS, asked);
    const within = new Map<string, string[]>();
    if (steps.some((s) => s.nested)) {
      for (const { task, name } of this.rows<{ task: string; name: string }>(
        ABOVE,
        asked,
      )) {
        within.set(task, [...(within.get(task) ?? []), name]);
      }
    }
    // A step is a step, even when it has started a run of its own.
    for (const row of steps) {
      places.set(row.task_id, {
        kind: "step",
        run: row.run_id,
        shape: row.name,
        within: within.get(row.task_id) ?? [],
        node: row.node,
        execution: row.execution,
        ...(row.item !== null && { item: row.item }),
        ...(row.outcome !== null && { outcome: row.outcome }),
      });
    }
    return places;
  }

  ownersIn(threads: readonly string[]): ReadonlyMap<string, ThreadOwnerTask> {
    if (threads.length === 0 || !this.hasRuns()) return new Map();
    return new Map(
      this.rows<{ thread: string; task: string; createdAt: string }>(
        OWNERS,
        JSON.stringify(threads),
      ).map(({ thread, task, createdAt }) => [thread, { task, createdAt }]),
    );
  }

  /** A database opened read only may be older than the run tables. */
  private hasRuns(): boolean {
    return (
      this.db
        .prepare("SELECT 1 FROM sqlite_master WHERE name = 'workflow_runs'")
        .get() !== undefined
    );
  }

  private rows<Row>(sql: string, asked: string): Row[] {
    return this.db.prepare(sql).all(asked) as Row[];
  }
}
