// The shapes and their runs as the page's two routes answer them. A fixed number
// of queries, however many shapes and runs there are.
import type Database from "better-sqlite3";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import { workflowRequest } from "../../../../../core/task/domain/model/workflow-title.ts";
import type {
  ShapeSummary,
  ShapeView,
} from "../../../../../core/workflow/domain/model/shape-runs.ts";
import type { WorkflowStep } from "../../../../../core/workflow/domain/model/workflow-listing.ts";
import type { WorkflowRun } from "../../../../../core/workflow/domain/model/workflow-run.ts";
import type { ShapeRunsReader } from "../../../../../core/workflow/ports/out/shape-runs.reader.ts";

type Node = {
  id: string;
  kind: string;
  agent?: string;
  instructions?: string;
};

type ShapeRow = {
  name: string;
  scope: string;
  description: string;
  graph: string;
  listed: number;
  runs: number;
  running: number;
};

type RunRow = {
  id: string;
  status: string;
  result: string | null;
  budget_usd: number | null;
  started_at: string;
  task: string;
  input: string;
  state: Task["state"];
  requested_by: Task["requestedBy"];
  thread: string;
};

type AttemptRow = {
  run_id: string;
  node: string;
  state: string;
  cost_usd: number;
};

// Shared shapes first, so a name is told by the one that all see.
const SHAPES = `
SELECT s.name, s.scope, v.description, v.graph,
       s.lifetime = 'persistent' AND s.status = 'active' AS listed,
       count(r.id) AS runs,
       count(CASE WHEN r.status = 'open' THEN 1 END) AS running
  FROM workflow_shapes s
  JOIN workflow_shape_versions v
    ON v.shape_id = s.id AND v.version = s.latest_version
  LEFT JOIN workflow_runs r ON r.shape_id = s.id
 WHERE @name IS NULL OR s.name = @name
 GROUP BY s.id
 ORDER BY s.name, s.scope <> 'shared', s.scope`;

const RUNS = `
SELECT r.id, r.status, r.result, r.budget_usd, r.started_at,
       t.id AS task, t.input, t.state, t.requested_by, t.thread
  FROM workflow_shapes s
  JOIN workflow_runs r ON r.shape_id = s.id
  JOIN tasks t ON t.id = r.owner_task
 WHERE s.name = ?
 ORDER BY r.started_at DESC, r.rowid DESC`;

const ASKED = "(SELECT value FROM json_each(?))";

const ATTEMPTS = `
SELECT run_id, node, state, cost_usd
  FROM workflow_run_attempts
 WHERE run_id IN ${ASKED}
 ORDER BY seq`;

// With max(), SQLite takes the other column from the row of the greatest.
const GRAPHS = `
SELECT run_id, graph, max(revision) AS revision
  FROM workflow_run_graphs
 WHERE run_id IN ${ASKED}
 GROUP BY run_id`;

/** The nodes of a graph that are steps: all but its ends. */
const stepsOfGraph = (graph: string): Node[] =>
  ((JSON.parse(graph) as { nodes?: Node[] }).nodes ?? []).filter(
    (n) => n.kind !== "end",
  );

function ownerOf(scope: string): Pick<ShapeSummary, "owner" | "ownerId"> {
  const [owner, ownerId] = scope.split(":");
  return (owner === "agent" || owner === "team") && ownerId
    ? { owner, ownerId }
    : { owner: "shared" };
}

function stepView(node: Node, index: number): WorkflowStep {
  return {
    id: node.id,
    order: index + 1,
    title: node.instructions?.split("\n", 1)[0] || node.id,
    ...(node.agent !== undefined && { agent: node.agent }),
    ...(node.kind === "human" && { gate: "human" as const }),
  };
}

/** An open run is as its owner's task is, which cannot be over yet. */
function stateOf({ status, result, state }: RunRow): Task["state"] {
  if (status === "open") return Task.isFinal(state) ? "working" : state;
  if (result === "success") return "completed";
  return result === "failed" ? "failed" : "canceled";
}

export class SqliteShapeRunsReader implements ShapeRunsReader {
  constructor(
    private readonly db: Database.Database,
    /** Shapes that ship with the server, which a store not yet synced lacks. */
    private readonly shipped: () => readonly string[] = () => [],
  ) {}

  names(): readonly string[] {
    const stored = this.db
      .prepare("SELECT name FROM workflow_shapes WHERE status != 'archived'")
      .all() as { name: string }[];
    return [...stored.map((s) => s.name), ...this.shipped()];
  }

  shapes(): readonly ShapeSummary[] {
    return this.summaries(null);
  }

  shape(name: string): ShapeView | null {
    const summary = this.summaries(name)[0];
    if (!summary) return null;
    const rows = this.db.prepare(RUNS).all(name) as RunRow[];
    const ids = JSON.stringify(rows.map((r) => r.id));
    const attempts = new Map<string, AttemptRow[]>();
    for (const a of this.db.prepare(ATTEMPTS).all(ids) as AttemptRow[]) {
      const of = attempts.get(a.run_id);
      if (of) of.push(a);
      else attempts.set(a.run_id, [a]);
    }
    const graphs = new Map(
      (
        this.db.prepare(GRAPHS).all(ids) as { run_id: string; graph: string }[]
      ).map((g) => [g.run_id, stepsOfGraph(g.graph)]),
    );

    const newest = rows[0]?.id;
    const nodes =
      (newest !== undefined && graphs.get(newest)) || this.latestNodes(name);
    const ran = [
      ...new Set((attempts.get(newest ?? "") ?? []).map((a) => a.node)),
    ];
    const ordered = [
      ...ran.flatMap((id) => nodes.filter((n) => n.id === id)),
      ...nodes.filter((n) => !ran.includes(n.id)),
    ];
    const place = new Map(ordered.map((n, i) => [n.id, i + 1]));

    const runs = rows.map((r): WorkflowRun => {
      const of = attempts.get(r.id) ?? [];
      const at =
        r.status === "open"
          ? (of.findLast((a) => a.state !== "ended") ?? of.at(-1))?.node
          : undefined;
      const index = at === undefined ? undefined : place.get(at);
      return {
        task: r.task,
        title: workflowRequest(r.input),
        state: stateOf(r),
        requestedBy: r.requested_by,
        costUsd: of.reduce((sum, a) => sum + a.cost_usd, 0),
        ...(r.budget_usd !== null && { budgetUsd: r.budget_usd }),
        ...(at !== undefined && { step: at }),
        ...(index !== undefined && { stepIndex: index }),
        steps: graphs.get(r.id)?.length ?? ordered.length,
        thread: r.thread,
        createdAt: r.started_at,
      };
    });
    return { summary, steps: ordered.map(stepView), runs };
  }

  private latestNodes(name: string): Node[] {
    const row = (this.db.prepare(SHAPES).all({ name }) as ShapeRow[]).find(
      (r) => r.listed === 1 || r.runs > 0,
    );
    return row ? stepsOfGraph(row.graph) : [];
  }

  /** One for each name that has a shape in use or a run. */
  private summaries(name: string | null): ShapeSummary[] {
    const out = new Map<string, ShapeSummary>();
    for (const row of this.db.prepare(SHAPES).all({ name }) as ShapeRow[]) {
      if (row.listed !== 1 && row.runs === 0) continue;
      const first = out.get(row.name);
      out.set(row.name, {
        ...(first ?? {
          name: row.name,
          ...ownerOf(row.scope),
          description: row.description,
          steps: stepsOfGraph(row.graph).map(stepView),
        }),
        runs: (first?.runs ?? 0) + row.runs,
        running: (first?.running ?? 0) + row.running,
      });
    }
    return [...out.values()];
  }
}
