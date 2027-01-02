import { readFileSync } from "node:fs";

/** The clock ticks per second (USER_HZ) Linux counts a start time in. */
const TICKS_PER_SECOND = 100;

/** When the process with this pid started, in epoch ms, from Linux `/proc`; null when the system does not tell. */
export function pidStartedAt(pid: number): number | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    // The command, in parentheses, may hold spaces: field 22 is counted from after it.
    const ticks = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]);
    const boot = /^btime (\d+)$/m.exec(readFileSync("/proc/stat", "utf8"))?.[1];
    const at = (Number(boot) + ticks / TICKS_PER_SECOND) * 1000;
    return Number.isNaN(at) ? null : at;
  } catch {
    return null;
  }
}
