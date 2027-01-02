// `pnpm cli log`: messages, gate decisions and final turn texts, oldest first.
import type { ListLogPort } from "../../../../core/gate/ports/in/list-log.port.ts";
import { ListLogQuery } from "../../../../core/gate/queries/list-log/list-log.query.ts";
import { formatLogRow } from "./log-line.ts";

export function printLogCli(
  listLog: ListLogPort,
  opts: { thread?: string; limit?: number },
  out: (line: string) => void,
): void {
  for (const row of listLog.execute(new ListLogQuery(opts))) {
    const line = formatLogRow(row);
    if (line) out(line);
  }
}
