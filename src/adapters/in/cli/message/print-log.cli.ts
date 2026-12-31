// `pnpm cli log`: messages, gate decisions and final turn texts, oldest first.
// It reads the log itself until E10.
import type { LogQueries } from "../../../../ports/store/log.ts";
import { formatLogRow } from "../format.ts";

export function printLogCli(
  logs: Pick<LogQueries, "log">,
  opts: { thread?: string; limit?: number },
  out: (line: string) => void,
): void {
  for (const row of logs.log(opts)) {
    const line = formatLogRow(row);
    if (line) out(line);
  }
}
