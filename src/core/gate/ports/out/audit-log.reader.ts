import type { LogRow } from "../../domain/model/log-row.ts";

export interface AuditLogReader {
  /** Messages, gate decisions and turns, oldest first (the last `limit` rows). */
  read(opts?: { thread?: string; limit?: number }): LogRow[];
}
