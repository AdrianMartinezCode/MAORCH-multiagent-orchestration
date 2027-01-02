// Rows of the run tables, written as they are, for tests of what is read from
// them.
import type Database from "better-sqlite3";

const time = (at: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, at));

export function runRows(db: Database.Database) {
  /** One shape for each name. */
  const shape = (name: string) => {
    db.prepare(
      `INSERT OR IGNORE INTO workflow_shapes
         (id, name, scope, lifetime, status, latest_version)
       VALUES (?, ?, 'team:dev', 'persistent', 'active', 1)`,
    ).run(`shape-${name}`, name);
    return `shape-${name}`;
  };
  return {
    shape,
    run(
      id: string,
      name: string,
      ownerTask: string,
      { at = 0, parent }: { at?: number; parent?: string } = {},
    ) {
      db.prepare(
        `INSERT INTO workflow_runs (id, owner_agent, owner_task, shape_id,
           shape_version, made, parent_run, parent_node, parent_execution,
           parent_try, status, state, counter, started_at)
         VALUES (?, 'lead', ?, ?, 1, 'used', ?, ?, ?, ?, 'open', '{}', 0, ?)`,
      ).run(
        id,
        ownerTask,
        shape(name),
        parent ?? null,
        parent ? "inner" : null,
        parent ? 1 : null,
        parent ? 1 : null,
        time(at).toISOString(),
      );
    },
    step(
      run: string,
      node: string,
      task: string,
      {
        execution = 1,
        item,
        outcome,
      }: { execution?: number; item?: number; outcome?: string } = {},
    ) {
      db.prepare(
        `INSERT INTO workflow_run_attempts (run_id, node, execution, item, try,
           state, task_id, outcome, cost_usd, told, reminded, owner_reminded,
           approved)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, 0, 0, 0, 0, 0)`,
      ).run(
        run,
        node,
        execution,
        item ?? null,
        outcome ? "ended" : "running",
        task,
        outcome ?? null,
      );
    },
  };
}
