import type Database from "better-sqlite3";
import type { LogRow } from "../../../core/gate/domain/model/log-row.ts";
import type { AuditLogReader } from "../../../core/gate/ports/out/audit-log.reader.ts";
import { readLog } from "./queries/log.ts";

export class SqliteAuditLogReader implements AuditLogReader {
  constructor(private readonly db: Database.Database) {}

  read(opts: { thread?: string; limit?: number } = {}): LogRow[] {
    return readLog(this.db, opts);
  }
}
