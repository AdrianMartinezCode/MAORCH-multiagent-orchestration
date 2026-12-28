// The server-start hooks of evals, with the real process and clock: marks the
// runs a dead process left `running` as `interrupted` (ADR 0162 §6), and says
// which runs a restart must wait for (ADR 0091).
import { readFileSync } from "node:fs";
import { hostname } from "node:os";
import type { TaskServiceDeps } from "../../../core/app/task-service.ts";
import { markInterrupted } from "../app/recover.ts";
import type { EvalsStore } from "../ports/store.ts";

/** Whether a process with this pid exists: signal 0 throws ESRCH when it does not, EPERM when it is another user's. */
export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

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

/**
 * Why a restart must wait: the runs this process works on. A run of another
 * process, such as `pnpm cli evals run`, survives the restart.
 */
export function liveRunsHold(deps: {
  store: { evals: Pick<EvalsStore, "runningRuns"> };
}): string | null {
  const host = hostname();
  const mine = deps.store.evals
    .runningRuns()
    .filter((run) => run.host === host && run.pid === process.pid);
  return mine.length ? `${mine.length} eval run(s) in progress` : null;
}

export function interruptDeadRuns(deps: TaskServiceDeps): void {
  markInterrupted({
    store: deps.store.evals,
    clock: deps.clock,
    proc: {
      host: hostname(),
      pid: process.pid,
      alive: pidAlive,
      startedAt: pidStartedAt,
    },
  });
}
