// The server-start hooks of evals, with the real process and clock: marks the
// runs a dead process left `running` as `interrupted` (ADR 0162 §6), and says
// which runs a restart must wait for (ADR 0091).
import { hostname } from "node:os";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { markInterrupted, type RecoverDeps } from "../../../app/recover.ts";

/** Whether a process with this pid exists: signal 0 throws ESRCH when it does not, EPERM when it is another user's. */
export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Why a restart must wait: the runs this process works on. A run of another
 * process, such as `pnpm cli evals run`, survives the restart.
 */
export function liveRunsHold(deps: {
  store: { evalRuns: Pick<RecoverDeps["evalRuns"], "running"> };
}): string | null {
  const host = hostname();
  const mine = deps.store.evalRuns
    .running()
    .filter((run) => run.host === host && run.pid === process.pid);
  return mine.length ? `${mine.length} eval run(s) in progress` : null;
}

export function interruptDeadRuns(deps: FeatureDeps): void {
  markInterrupted({
    evalRuns: deps.store.evalRuns,
    clock: deps.clock,
    proc: { host: hostname(), alive: pidAlive },
  });
}
