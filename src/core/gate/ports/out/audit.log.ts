import type { AuditEntry } from "../../domain/model/audit-entry.ts";

export interface AuditLog {
  audit(entry: AuditEntry): void;
}
