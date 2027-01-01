import type { LogRow } from "../../domain/model/log-row.ts";
import type { ListLogPort } from "../../ports/in/list-log.port.ts";
import type { AuditLogReader } from "../../ports/out/audit-log.reader.ts";
import type { ListLogQuery } from "./list-log.query.ts";

export class ListLogUseCase implements ListLogPort {
  constructor(private readonly log: AuditLogReader) {}

  execute({ filter }: ListLogQuery): LogRow[] {
    return this.log.read(filter);
  }
}
