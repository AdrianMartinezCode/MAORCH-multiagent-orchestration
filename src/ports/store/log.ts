import type { AuditEntry } from "../../core/gate/domain/model/audit-entry.ts";
import type { StoredMessage } from "../../core/message/domain/model/message.ts";
import type { TurnRecord } from "../../core/turn/domain/model/turn.ts";

export type LogRow =
  | { type: "message"; at: string; message: StoredMessage }
  | { type: "audit"; at: string; entry: AuditEntry }
  | { type: "turn"; at: string; turn: TurnRecord };

export interface LogQueries {
  /** Messages, gate decisions and turns, oldest first (the last `limit` rows). */
  log(opts?: { thread?: string; limit?: number }): LogRow[];
}
