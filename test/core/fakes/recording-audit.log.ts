import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import type { AuditLog } from "../../../src/core/gate/ports/out/audit.log.ts";

export class RecordingAuditLog implements AuditLog {
  readonly rows: AuditEntry[] = [];

  audit(entry: AuditEntry): void {
    this.rows.push(entry);
  }
}
