import type { AuditEntry, AuditLog } from "../../../src/ports/store/audit.ts";

export class RecordingAuditLog implements AuditLog {
  readonly rows: AuditEntry[] = [];

  audit(entry: AuditEntry): void {
    this.rows.push(entry);
  }
}
