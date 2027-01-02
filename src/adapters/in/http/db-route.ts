import type { Hono } from "hono";
import type { DbTableReader } from "../../../core/shared/db-table.reader.ts";
import { isDbTable } from "../../../core/shared/db-tables.ts";

const MAX_LIMIT = 200;

/**
 * `GET /api/db`: the readable tables with their row counts.
 * `GET /api/db/:table?before=<rowid>&limit=<n>`: rows newest first, with
 * `next` as the cursor for older rows (ADR 0046). Read-only.
 */
export function dbRoutes(app: Hono, deps: { tables: DbTableReader }): void {
  app.get("/api/db", (c) => c.json(deps.tables.tableCounts()));

  app.get("/api/db/:table", (c) => {
    const table = c.req.param("table");
    if (!isDbTable(table)) return c.json({ error: `no table '${table}'` }, 404);
    const limit = Number(c.req.query("limit") ?? 50);
    const raw = c.req.query("before");
    const before = raw === undefined ? null : Number(raw);
    if (!Number.isInteger(limit) || limit <= 0 || limit > MAX_LIMIT) {
      return c.json(
        { error: `limit must be an integer from 1 to ${MAX_LIMIT}` },
        400,
      );
    }
    if (before !== null && !Number.isInteger(before)) {
      return c.json({ error: "before must be a row id" }, 400);
    }
    return c.json(deps.tables.readTable(table, { before, limit }));
  });
}
