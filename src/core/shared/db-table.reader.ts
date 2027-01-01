// The database tab shows raw tables: no rule and no entity, so its route reads
// this port directly (docs/standards/patterns.md, "Entry point").
import type { DbTable } from "./db-tables.ts";

export type TablePage = {
  table: DbTable;
  /** Newest first; each row has `_rowid`. */
  rows: Record<string, unknown>[];
  /** Pass as `before` for the next, older page; null at the end. */
  next: number | null;
};

export interface DbTableReader {
  /** Row counts of the tables the database tab may read (ADR 0046). */
  tableCounts(): { name: DbTable; rows: number }[];
  /** One page of an allow-listed table, newest first (ADR 0046). */
  readTable(
    table: DbTable,
    opts: { before: number | null; limit: number },
  ): TablePage;
}
