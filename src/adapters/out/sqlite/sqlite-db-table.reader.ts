import type Database from "better-sqlite3";
import type {
  DbTableReader,
  TablePage,
} from "../../../core/shared/db-table.reader.ts";
import type { DbTable } from "../../../core/shared/db-tables.ts";
import { readTable, tableCounts } from "./queries/browse.ts";

export class SqliteDbTableReader implements DbTableReader {
  constructor(private readonly db: Database.Database) {}

  tableCounts(): { name: DbTable; rows: number }[] {
    return tableCounts(this.db);
  }

  readTable(
    table: DbTable,
    opts: { before: number | null; limit: number },
  ): TablePage {
    return readTable(this.db, table, opts);
  }
}
