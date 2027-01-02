// Shapes in SQLite: one row per shape, one per version, never updated, and the
// switches of the defaults. Graphs are stored in the one JSON format.
import type Database from "better-sqlite3";
import { now } from "../../../../../adapters/out/sqlite/rows.ts";
import { ShapeConflictError } from "../../../domain/errors/shape-conflict.error.ts";
import { ShapeNameTakenError } from "../../../domain/errors/shape-name-taken.error.ts";
import { UnreadableShapeError } from "../../../domain/errors/unreadable-shape.error.ts";
import type { Graph } from "../../../domain/model/graph.ts";
import type {
  Shape,
  ShapeLifetime,
  ShapeOrigin,
  ShapeScope,
  ShapeStatus,
  ShapeSummary,
} from "../../../domain/model/shape.ts";
import type { ShapeVersion } from "../../../domain/model/shape-request.ts";
import type {
  DefaultSwitches,
  FoundShapes,
  ShapeFilter,
  ShapeRepository,
  UnreadableShape,
} from "../../../ports/out/shape.repository.ts";
import { readGraph, writeGraph } from "../json/shape-json.mapper.ts";

/** The name of the switch of all the defaults, which no shape has. */
const ALL = "*";

type SummaryRow = {
  id: string;
  name: string;
  scope: ShapeScope;
  lifetime: ShapeLifetime;
  status: ShapeStatus;
  top_task: string | null;
  system: number;
  from_shape: string | null;
  from_version: number | null;
  version: number;
  title: string;
  description: string;
  when_to_use: string;
  not_for: string;
  origin_kind: ShapeOrigin["kind"];
  origin_id: string;
  made_by_agent: string | null;
  made_by_task: string | null;
  made_at: string;
  tainted: number;
};

type ShapeRow = SummaryRow & { graph: string };

const COLUMNS = `s.id, s.name, s.scope, s.lifetime, s.status, s.top_task,
  s.system, s.from_shape, s.from_version, v.version, v.title, v.description,
  v.when_to_use, v.not_for, v.origin_kind, v.origin_id, v.made_by_agent,
  v.made_by_task, v.made_at, v.tainted`;

const LATEST = `workflow_shapes s JOIN workflow_shape_versions v
  ON v.shape_id = s.id AND v.version = s.latest_version`;

const ORDER = "ORDER BY s.name, s.scope, s.id";

type MakerRow = Pick<
  SummaryRow,
  | "version"
  | "origin_kind"
  | "origin_id"
  | "made_by_agent"
  | "made_by_task"
  | "made_at"
>;

const toMaker = (row: MakerRow): Pick<ShapeSummary, "origin" | "madeBy"> => ({
  origin: { kind: row.origin_kind, id: row.origin_id },
  madeBy: {
    agent: row.made_by_agent,
    task: row.made_by_task,
    at: row.made_at,
  },
});

function toSummary(row: SummaryRow): ShapeSummary {
  return {
    id: row.id,
    name: row.name,
    scope: row.scope,
    lifetime: row.lifetime,
    status: row.status,
    ...(row.top_task === null ? {} : { topTask: row.top_task }),
    ...(row.system ? { system: true as const } : {}),
    ...(row.from_shape === null
      ? {}
      : {
          madeFrom: { id: row.from_shape, version: Number(row.from_version) },
        }),
    version: row.version,
    title: row.title,
    description: row.description,
    whenToUse: row.when_to_use,
    notFor: row.not_for,
    ...toMaker(row),
    tainted: row.tainted === 1,
  };
}

function toGraph(row: ShapeRow): Graph {
  const unreadable = (problem: string) =>
    new UnreadableShapeError(row.id, row.version, problem);
  let json: unknown;
  try {
    json = JSON.parse(row.graph);
  } catch {
    throw unreadable("its graph is not JSON");
  }
  const read = readGraph(json);
  if ("value" in read) return read.value;
  throw unreadable(
    read.problems.map((p) => `${p.at}: ${p.problem}`).join("; "),
  );
}

const toShape = (row: ShapeRow) =>
  ({ ...toSummary(row), graph: toGraph(row) }) as Shape;

export class SqliteShapeRepository implements ShapeRepository {
  constructor(private readonly db: Database.Database) {}

  add(shape: Shape): void {
    this.naming(shape, () => {
      this.db
        .prepare(
          `INSERT INTO workflow_shapes (id, name, scope, lifetime, status,
             top_task, system, from_shape, from_version, latest_version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          shape.id,
          shape.name,
          shape.scope,
          shape.lifetime,
          shape.status,
          shape.topTask ?? null,
          shape.system ? 1 : 0,
          shape.madeFrom?.id ?? null,
          shape.madeFrom?.version ?? null,
          shape.version,
        );
      this.insertVersion(shape);
    });
  }

  addVersion(next: Shape): void {
    this.db.transaction(() => {
      const { changes } = this.db
        .prepare(
          `UPDATE workflow_shapes SET latest_version = ?
           WHERE id = ? AND latest_version = ? AND status = ?`,
        )
        .run(next.version, next.id, next.version - 1, next.status);
      if (changes === 0) throw new ShapeConflictError(next.id);
      this.insertVersion(next);
    })();
  }

  setStatus(
    read: Pick<ShapeSummary, "id" | "version" | "status">,
    status: ShapeStatus,
  ): void {
    const held = this.db
      .prepare("SELECT name, scope FROM workflow_shapes WHERE id = ?")
      .get(read.id) as Pick<SummaryRow, "name" | "scope"> | undefined;
    if (!held) throw new ShapeConflictError(read.id);
    this.naming(held, () => {
      const { changes } = this.db
        .prepare(
          `UPDATE workflow_shapes SET status = ?
           WHERE id = ? AND latest_version = ? AND status = ?`,
        )
        .run(status, read.id, read.version, read.status);
      if (changes === 0) throw new ShapeConflictError(read.id);
    });
  }

  setSystem(id: string, system: boolean): void {
    const { changes } = this.db
      .prepare("UPDATE workflow_shapes SET system = ? WHERE id = ?")
      .run(system ? 1 : 0, id);
    if (changes === 0) throw new ShapeConflictError(id);
  }

  get(id: string, version?: number): Shape | null {
    const row = this.db
      .prepare(
        `SELECT ${COLUMNS}, v.graph FROM workflow_shapes s
         JOIN workflow_shape_versions v ON v.shape_id = s.id
         WHERE s.id = ? AND v.version = coalesce(?, s.latest_version)`,
      )
      .get(id, version ?? null) as ShapeRow | undefined;
    return row ? toShape(row) : null;
  }

  versions(id: string): ShapeVersion[] {
    const rows = this.db
      .prepare(
        `SELECT version, origin_kind, origin_id, made_by_agent, made_by_task,
           made_at FROM workflow_shape_versions
         WHERE shape_id = ? ORDER BY version DESC`,
      )
      .all(id) as MakerRow[];
    return rows.map((row) => ({ version: row.version, ...toMaker(row) }));
  }

  findByName(name: string, scope?: ShapeScope): FoundShapes {
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS}, v.graph FROM ${LATEST}
         WHERE s.lifetime = 'persistent' AND s.name = ?
           AND s.scope = coalesce(?, s.scope) ${ORDER}`,
      )
      .all(name, scope ?? null) as ShapeRow[];
    const shapes: Shape[] = [];
    const unreadable: UnreadableShape[] = [];
    for (const row of rows) {
      try {
        shapes.push(toShape(row));
      } catch (e) {
        if (!(e instanceof UnreadableShapeError)) throw e;
        unreadable.push({ id: e.id, version: e.version, problem: e.problem });
      }
    }
    return { shapes, unreadable };
  }

  list({ seenFrom, statuses, lifetimes }: ShapeFilter = {}): ShapeSummary[] {
    const where: string[] = [];
    const values: string[] = [];
    if (seenFrom) {
      where.push(`CASE s.lifetime WHEN 'ephemeral' THEN s.top_task = ?
        ELSE s.scope NOT LIKE 'project:%' OR s.scope = ? END`);
      // A null project matches no scope.
      values.push(seenFrom.topTask, `project:${seenFrom.project ?? ""}`);
    }
    for (const [column, allowed] of [
      ["s.status", statuses],
      ["s.lifetime", lifetimes],
    ] as const) {
      if (!allowed) continue;
      where.push(`${column} IN (SELECT value FROM json_each(?))`);
      values.push(JSON.stringify(allowed));
    }
    return this.summaries(where, values);
  }

  ephemeralOf(topTask: string): ShapeSummary[] {
    return this.summaries(["s.top_task = ?"], [topTask]);
  }

  switches(): DefaultSwitches {
    const rows = this.db
      .prepare("SELECT name, is_on FROM workflow_default_switches")
      .all() as { name: string; is_on: number }[];
    const named = new Map(rows.map((r) => [r.name, r.is_on === 1]));
    const all = named.get(ALL) ?? true;
    named.delete(ALL);
    return { all, named };
  }

  setSwitch(name: string | null, on: boolean): void {
    this.db
      .prepare(
        `INSERT INTO workflow_default_switches (name, is_on, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT (name) DO UPDATE SET is_on = excluded.is_on,
           updated_at = excluded.updated_at`,
      )
      .run(name ?? ALL, on ? 1 : 0, now());
  }

  private summaries(where: string[], values: string[]): ShapeSummary[] {
    const condition = where.map((w) => `(${w})`).join(" AND ") || "1";
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} FROM ${LATEST} WHERE ${condition} ${ORDER}`)
      .all(...values) as SummaryRow[];
    return rows.map(toSummary);
  }

  /** In one transaction; the name index's refusal is told as the domain's. */
  private naming(
    shape: { readonly name: string; readonly scope: ShapeScope },
    write: () => void,
  ): void {
    try {
      this.db.transaction(write)();
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string };
      if (
        code === "SQLITE_CONSTRAINT_UNIQUE" &&
        message?.includes("workflow_shapes.name")
      ) {
        throw new ShapeNameTakenError(shape.name, shape.scope);
      }
      throw e;
    }
  }

  private insertVersion(shape: Shape): void {
    this.db
      .prepare(
        `INSERT INTO workflow_shape_versions (shape_id, version, title,
           description, when_to_use, not_for, graph, origin_kind, origin_id,
           made_by_agent, made_by_task, made_at, tainted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        shape.id,
        shape.version,
        shape.title,
        shape.description,
        shape.whenToUse,
        shape.notFor,
        JSON.stringify(writeGraph(shape.graph)),
        shape.origin.kind,
        shape.origin.id,
        shape.madeBy.agent,
        shape.madeBy.task,
        shape.madeBy.at,
        shape.tainted ? 1 : 0,
      );
  }
}
