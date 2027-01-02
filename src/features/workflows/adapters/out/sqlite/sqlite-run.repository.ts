// Runs in SQLite: one row per run with the state of the domain as JSON, one per
// graph it had, never updated, and one per attempt. Each write is one statement
// or its own transaction, so it joins that of the caller.
import type Database from "better-sqlite3";
import { RunConflictError } from "../../../domain/errors/run-conflict.error.ts";
import { UnreadableRunError } from "../../../domain/errors/unreadable-run.error.ts";
import type {
  Attempt,
  AttemptState,
  AttemptWork,
} from "../../../domain/model/attempt.ts";
import type { GraphRevision } from "../../../domain/model/graph-revision.ts";
import type { RunResult, RunValues } from "../../../domain/model/run.ts";
import type { ShapeUse } from "../../../domain/model/shape-request.ts";
import type {
  RunMade,
  RunStatus,
  RunSummary,
  StoredRun,
} from "../../../domain/model/stored-run.ts";
import type {
  RunFilter,
  RunRepository,
} from "../../../ports/out/run.repository.ts";
import { readRunState, writeRunState } from "../json/run-state-json.mapper.ts";
import { readGraph, writeGraph } from "../json/shape-json.mapper.ts";

type RunRow = {
  id: string;
  owner_agent: string;
  owner_task: string;
  shape_id: string;
  shape_version: number;
  made: RunMade;
  from_shape: string | null;
  from_version: number | null;
  parent_run: string | null;
  parent_node: string | null;
  parent_execution: number | null;
  parent_item: number | null;
  parent_try: number | null;
  status: RunStatus;
  result: RunResult | null;
  budget_usd: number | null;
  counter: number;
  started_at: string;
  ended_at: string | null;
};

type GraphRow = {
  run_id: string;
  revision: number;
  graph: string;
  parameters: string;
  shapes: string;
  made_by: string;
  why: string;
  made_at: string;
};

type AttemptRow = {
  run_id: string;
  node: string;
  execution: number;
  item: number | null;
  try: number;
  state: AttemptState;
  reason: string | null;
  task_id: string | null;
  nested_run_id: string | null;
  question_id: string | null;
  message_id: string | null;
  outcome: string | null;
  outputs: string | null;
  error: string | null;
  cost_usd: number;
  started_at: string | null;
  ended_at: string | null;
  told: number;
  reminded: number;
  owner_reminded: number;
  asked_rule: string | null;
  approved: number;
};

const COLUMNS = `id, owner_agent, owner_task, shape_id, shape_version, made,
  from_shape, from_version, parent_run, parent_node, parent_execution,
  parent_item, parent_try, status, result, budget_usd, counter, started_at,
  ended_at`;

/**
 * A run counts for its own shape, and for the one it was adapted from when that
 * is another.
 */
export const USE_OF_SHAPES = `
  SELECT shape, SUM(own) AS runs, SUM(open) AS open,
         SUM(1 - own) AS adapted, MAX(started_at) AS last_started_at
    FROM (
      SELECT shape_id AS shape, 1 AS own, status = 'open' AS open, started_at
        FROM workflow_runs
      UNION ALL
      SELECT from_shape, 0, 0, started_at
        FROM workflow_runs
       WHERE from_shape <> shape_id
    )
   GROUP BY shape`;

/** Runs that started at the same time keep the order they were stored in. */
const OLDEST_FIRST = "ORDER BY started_at, rowid";

/** The column that holds the id of each kind of work. */
const WORK_COLUMNS = {
  task: "task_id",
  run: "nested_run_id",
  question: "question_id",
  message: "message_id",
} as const satisfies Record<AttemptWork["kind"], keyof AttemptRow>;

function toSummary(row: RunRow): RunSummary {
  return {
    id: row.id,
    ownerAgent: row.owner_agent,
    ownerTask: row.owner_task,
    shape: { id: row.shape_id, version: row.shape_version },
    made: row.made,
    ...(row.from_shape === null
      ? {}
      : {
          madeFrom: { id: row.from_shape, version: Number(row.from_version) },
        }),
    ...(row.parent_run === null
      ? {}
      : {
          parent: {
            runId: row.parent_run,
            node: String(row.parent_node),
            execution: Number(row.parent_execution),
            ...(row.parent_item === null ? {} : { item: row.parent_item }),
            try: Number(row.parent_try),
          },
        }),
    status: row.status,
    ...(row.result === null ? {} : { result: row.result }),
    ...(row.budget_usd === null ? {} : { budgetUsd: row.budget_usd }),
    counter: row.counter,
    startedAt: row.started_at,
    ...(row.ended_at === null ? {} : { endedAt: row.ended_at }),
  };
}

function parsed(runId: string, what: string, stored: string): unknown {
  try {
    return JSON.parse(stored);
  } catch {
    throw new UnreadableRunError(runId, `${what} is not JSON`);
  }
}

function toRevision(row: GraphRow): GraphRevision {
  const at = `revision ${row.revision}`;
  const read = readGraph(parsed(row.run_id, `the graph of ${at}`, row.graph));
  if (!("value" in read)) {
    const problems = read.problems.map((p) => `${p.at}: ${p.problem}`);
    throw new UnreadableRunError(
      row.run_id,
      `the graph of ${at}: ${problems.join("; ")}`,
    );
  }
  return {
    runId: row.run_id,
    revision: row.revision,
    graph: read.value,
    parameters: parsed(
      row.run_id,
      `the parameters of ${at}`,
      row.parameters,
    ) as RunValues,
    shapes: parsed(
      row.run_id,
      `the shapes of ${at}`,
      row.shapes,
    ) as GraphRevision["shapes"],
    by: row.made_by,
    why: row.why,
    at: row.made_at,
  };
}

function toWork(row: AttemptRow): AttemptWork | undefined {
  for (const [kind, column] of Object.entries(WORK_COLUMNS)) {
    const id = row[column];
    if (id !== null) return { kind: kind as AttemptWork["kind"], id };
  }
  return undefined;
}

function toAttempt(row: AttemptRow): Attempt {
  const by = toWork(row);
  return {
    runId: row.run_id,
    node: row.node,
    execution: row.execution,
    ...(row.item === null ? {} : { item: row.item }),
    try: row.try,
    state: row.state,
    ...(row.reason === null ? {} : { reason: row.reason }),
    ...(by ? { by } : {}),
    ...(row.outcome === null ? {} : { outcome: row.outcome }),
    ...(row.outputs === null
      ? {}
      : {
          outputs: parsed(
            row.run_id,
            `the outputs of node ${row.node}`,
            row.outputs,
          ) as RunValues,
        }),
    ...(row.error === null ? {} : { error: row.error }),
    costUsd: row.cost_usd,
    ...(row.started_at === null ? {} : { startedAt: row.started_at }),
    ...(row.ended_at === null ? {} : { endedAt: row.ended_at }),
    told: row.told === 1,
    reminded: row.reminded === 1,
    ...(row.owner_reminded === 1 ? { ownerReminded: true as const } : {}),
    ...(row.asked_rule === null ? {} : { askedRule: row.asked_rule }),
    ...(row.approved === 1 ? { approved: true as const } : {}),
  };
}

const keyValues = (a: Attempt) =>
  [a.runId, a.node, a.execution, a.item ?? null, a.try] as const;

/** Everything of an attempt that may change, in the order of the statements. */
function attemptValues(a: Attempt) {
  const work = (kind: AttemptWork["kind"]) =>
    a.by?.kind === kind ? a.by.id : null;
  return [
    a.state,
    a.reason ?? null,
    work("task"),
    work("run"),
    work("question"),
    work("message"),
    a.outcome ?? null,
    a.outputs === undefined ? null : JSON.stringify(a.outputs),
    a.error ?? null,
    a.costUsd,
    a.startedAt ?? null,
    a.endedAt ?? null,
    a.told ? 1 : 0,
    a.reminded ? 1 : 0,
    a.ownerReminded ? 1 : 0,
    a.askedRule ?? null,
    a.approved ? 1 : 0,
  ];
}

/** A refusal of the database is a conflict of the domain. */
function refusing<T>(what: string, write: () => T): T {
  try {
    return write();
  } catch (e) {
    const { code, message } = e as { code?: string; message?: string };
    if (code?.startsWith("SQLITE_CONSTRAINT")) {
      throw new RunConflictError(`${what} was refused: ${message}.`);
    }
    throw e;
  }
}

export class SqliteRunRepository implements RunRepository {
  constructor(private readonly db: Database.Database) {}

  open(run: StoredRun, first: GraphRevision): void {
    refusing(`The new run \`${run.id}\``, () =>
      this.db.transaction(() => {
        this.db
          .prepare(
            `INSERT INTO workflow_runs (${COLUMNS}, state)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            run.id,
            run.ownerAgent,
            run.ownerTask,
            run.shape.id,
            run.shape.version,
            run.made,
            run.madeFrom?.id ?? null,
            run.madeFrom?.version ?? null,
            run.parent?.runId ?? null,
            run.parent?.node ?? null,
            run.parent?.execution ?? null,
            run.parent?.item ?? null,
            run.parent?.try ?? null,
            run.status,
            run.result ?? null,
            run.budgetUsd ?? null,
            run.counter,
            run.startedAt,
            run.endedAt ?? null,
            writeRunState(run.state),
          );
        this.insertGraph(first);
      })(),
    );
  }

  get(id: string): StoredRun | null {
    const row = this.db
      .prepare(`SELECT ${COLUMNS}, state FROM workflow_runs WHERE id = ?`)
      .get(id) as (RunRow & { state: string }) | undefined;
    if (!row) return null;
    const read = readRunState(row.state);
    if (!("value" in read)) throw new UnreadableRunError(id, read.problem);
    const graph = this.db
      .prepare(
        "SELECT * FROM workflow_run_graphs WHERE run_id = ? AND revision = ?",
      )
      .get(id, read.value.revision) as GraphRow | undefined;
    if (!graph) {
      throw new UnreadableRunError(
        id,
        `the graph of revision ${read.value.revision} is missing`,
      );
    }
    return {
      ...toSummary(row),
      state: { ...read.value, graph: toRevision(graph).graph },
    };
  }

  save(run: StoredRun): boolean {
    const { changes } = this.db
      .prepare(
        `UPDATE workflow_runs SET status = ?, result = ?, budget_usd = ?,
           ended_at = ?, state = ?, counter = counter + 1
         WHERE id = ? AND counter = ?`,
      )
      .run(
        run.status,
        run.result ?? null,
        run.budgetUsd ?? null,
        run.endedAt ?? null,
        writeRunState(run.state),
        run.id,
        run.counter,
      );
    return changes === 1;
  }

  addGraph(revision: GraphRevision): void {
    refusing(
      `Revision ${revision.revision} of the run \`${revision.runId}\``,
      () => this.insertGraph(revision),
    );
  }

  graphs(runId: string): GraphRevision[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM workflow_run_graphs WHERE run_id = ? ORDER BY revision",
      )
      .all(runId) as GraphRow[];
    return rows.map(toRevision);
  }

  addAttempt(attempt: Attempt): void {
    refusing(`The new attempt of node \`${attempt.node}\``, () =>
      this.db
        .prepare(
          `INSERT INTO workflow_run_attempts (run_id, node, execution, item,
             try, state, reason, task_id, nested_run_id, question_id,
             message_id, outcome, outputs, error, cost_usd, started_at,
             ended_at, told, reminded, owner_reminded, asked_rule, approved)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
             ?, ?, ?)`,
        )
        .run(...keyValues(attempt), ...attemptValues(attempt)),
    );
  }

  changeAttempt(attempt: Attempt): void {
    const what = `The change of an attempt of node \`${attempt.node}\``;
    const { changes } = refusing(what, () =>
      this.db
        .prepare(
          `UPDATE workflow_run_attempts SET state = ?, reason = ?, task_id = ?,
             nested_run_id = ?, question_id = ?, message_id = ?, outcome = ?,
             outputs = ?, error = ?, cost_usd = ?, started_at = ?,
             ended_at = ?, told = ?, reminded = ?, owner_reminded = ?,
             asked_rule = ?, approved = ?
           WHERE run_id = ? AND node = ? AND execution = ? AND item IS ?
             AND try = ?`,
        )
        .run(...attemptValues(attempt), ...keyValues(attempt)),
    );
    if (changes === 0) {
      throw new RunConflictError(`${what} was refused: it is not stored.`);
    }
  }

  attempts(runId: string): Attempt[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM workflow_run_attempts WHERE run_id = ? ORDER BY seq",
      )
      .all(runId) as AttemptRow[];
    return rows.map(toAttempt);
  }

  openRuns(): RunSummary[] {
    return this.summaries(`WHERE status = 'open' ${OLDEST_FIRST}`);
  }

  ofOwnerTask(ownerTask: string): RunSummary[] {
    return this.summaries(`WHERE owner_task = ? ${OLDEST_FIRST}`, ownerTask);
  }

  list(filter: RunFilter): RunSummary[] {
    const named = [
      ["owner_agent", filter.ownerAgent],
      ["owner_task", filter.ownerTask],
      ["shape_id", filter.shapeId],
      ["status", filter.status],
    ].filter(([, v]) => v !== undefined) as [string, string][];
    const conditions = named.map(([column]) => `${column} = ?`);
    const values = named.map(([, v]) => v);
    if (filter.ofShape !== undefined) {
      conditions.push("(shape_id = ? OR from_shape = ?)");
      values.push(filter.ofShape, filter.ofShape);
    }
    if (filter.before !== undefined) {
      // The same two columns as the order, so that a new run moves nothing.
      conditions.push(
        `(started_at, rowid) <
           (SELECT started_at, rowid FROM workflow_runs WHERE id = ?)`,
      );
      values.push(filter.before);
    }
    const where = conditions.join(" AND ") || "1";
    return this.summaries(
      `WHERE ${where} ORDER BY started_at DESC, rowid DESC LIMIT ?`,
      ...values,
      // SQLite reads a negative limit as none.
      filter.limit ?? -1,
    );
  }

  has(id: string): boolean {
    return (
      this.db.prepare("SELECT 1 FROM workflow_runs WHERE id = ?").get(id) !==
      undefined
    );
  }

  shapeUse(): Map<string, ShapeUse> {
    const rows = this.db.prepare(USE_OF_SHAPES).all() as {
      shape: string;
      runs: number;
      open: number;
      adapted: number;
      last_started_at: string;
    }[];
    return new Map(
      rows.map(({ shape, runs, open, adapted, last_started_at }) => [
        shape,
        { runs, open, adapted, lastStartedAt: last_started_at },
      ]),
    );
  }

  attemptOfTask(taskId: string): Attempt | null {
    return this.attemptOf("task", taskId);
  }

  attemptOfQuestion(questionId: string): Attempt | null {
    return this.attemptOf("question", questionId);
  }

  attemptOfRun(runId: string): Attempt | null {
    return this.attemptOf("run", runId);
  }

  private attemptOf(kind: AttemptWork["kind"], id: string): Attempt | null {
    const row = this.db
      .prepare(
        `SELECT * FROM workflow_run_attempts WHERE ${WORK_COLUMNS[kind]} = ?`,
      )
      .get(id) as AttemptRow | undefined;
    return row ? toAttempt(row) : null;
  }

  private summaries(
    rest: string,
    ...values: (string | number)[]
  ): RunSummary[] {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} FROM workflow_runs ${rest}`)
      .all(...values) as RunRow[];
    return rows.map(toSummary);
  }

  private insertGraph(revision: GraphRevision): void {
    this.db
      .prepare(
        `INSERT INTO workflow_run_graphs (run_id, revision, graph, parameters,
           shapes, made_by, why, made_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        revision.runId,
        revision.revision,
        JSON.stringify(writeGraph(revision.graph)),
        JSON.stringify(revision.parameters),
        JSON.stringify(revision.shapes),
        revision.by,
        revision.why,
        revision.at,
      );
  }
}
