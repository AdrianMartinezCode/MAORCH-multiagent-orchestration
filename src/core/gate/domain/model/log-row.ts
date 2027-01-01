import type { StoredMessage } from "../../../message/domain/model/message.ts";
import type { TurnRecord } from "../../../turn/domain/model/turn.ts";
import type { AuditEntry } from "./audit-entry.ts";

export type LogRow =
  | { type: "message"; at: string; message: StoredMessage }
  | { type: "audit"; at: string; entry: AuditEntry }
  | { type: "turn"; at: string; turn: TurnRecord };
