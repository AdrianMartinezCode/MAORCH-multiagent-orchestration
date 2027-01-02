// Rows of the run tables, written as they are, for tests of what is read from
// them.
import type Database from "better-sqlite3";

const time = (at: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, at));

export function runRows(db: Database.Database) {
  /** One shape for each name. */
  const shape = (name: string) => {
    // A trigger refuses a second insert, even one that is to be ignored.
    const id = `shape-${name}`;
    const has = db.prepare("SELECT 1 FROM workflow_shapes WHERE id = ?");
    if (has.get(id) === undefined) {
      db.prepare(
        `INSERT INTO workflow_shapes
           (id, name, scope, lifetime, status, latest_version)
         VALUES (?, ?, 'team:dev', 'persistent', 'active', 1)`,
      ).run(id, name);
    }
    return id;
  };
  return {
    shape,
    /** The shape's version 1, with these nodes. */
    version(name: string, description: string, nodes: unknown[]) {
      db.prepare(
        `INSERT INTO workflow_shape_versions (shape_id, version, title,
           description, when_to_use, not_for, graph, origin_kind, origin_id,
           made_at, tainted)
         VALUES (?, 1, ?, ?, '', '', ?, 'maorch', 'x', ?, 0)`,
      ).run(
        shape(name),
        name,
        description,
        JSON.stringify({ nodes }),
        time(0).toISOString(),
      );
    },
    /** The run's first graph. */
    graph(run: string, nodes: unknown[]) {
      db.prepare(
        `INSERT INTO workflow_run_graphs (run_id, revision, graph, parameters,
           shapes, made_by, why, made_at)
         VALUES (?, 1, ?, '{}', '{}', 'lead', 'start', ?)`,
      ).run(run, JSON.stringify({ nodes }), time(0).toISOString());
    },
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
