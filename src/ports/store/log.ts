import type { StoredMessage } from "../../core/message/domain/model/message.ts";
import type { AuditEntry } from "../../core/gate/ports/out/audit.log.ts";
import type { TurnRecord } from "./turn.ts";

export type LogRow =
  | { type: "message"; at: string; message: StoredMessage }
  | { type: "audit"; at: string; entry: AuditEntry }
  | { type: "turn"; at: string; turn: TurnRecord };

export interface LogQueries {
  /** Messages, gate decisions and turns, oldest first (the last `limit` rows). */
  log(opts?: { thread?: string; limit?: number }): LogRow[];
}
