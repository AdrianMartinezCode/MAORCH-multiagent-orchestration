import type { GetLastSweepPort } from "../../../../core/worktree/ports/in/get-last-sweep.port.ts";
import { GetLastSweepQuery } from "../../../../core/worktree/queries/get-last-sweep/get-last-sweep.query.ts";
import { printSweep } from "./print-sweep.ts";

/** Prints the last recorded sweep. */
export async function worktreesReport(
  getLastSweep: GetLastSweepPort,
  out: (line: string) => void,
): Promise<void> {
  const entries = await getLastSweep.execute(new GetLastSweepQuery());
  const [first] = entries;
  if (!first) {
    out("no sweep recorded");
    return;
  }
  out(`sweep ${first.sweep}`);
  printSweep(out, entries);
}
