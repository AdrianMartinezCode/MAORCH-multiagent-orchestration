// Interrupted runs (ADR 0162 §6): a run is `running` while its process works on
// it. When the server starts, a run of this host whose process is gone will never
// finish, so it is marked `interrupted`. The process is gone when its pid is dead,
// is this server's own (a starting server owns no run yet) or now belongs to a
// process started after the run. A live process that may own the run, another
// host's run and a run from before v21 (no pid) are left alone.
import type { Clock } from "../../../core/shared/clock.ts";
import type { EvalsStore } from "../ports/store.ts";

export type RecoverDeps = {
  store: Pick<EvalsStore, "runningRuns" | "interruptRun">;
  clock: Pick<Clock, "now">;
  /** This process (its host name and pid), and what the system tells of another pid. */
  proc: {
    host: string;
    pid: number;
    alive(pid: number): boolean;
    /** When that process started, in epoch ms; null when it cannot be known. */
    startedAt(pid: number): number | null;
  };
};

/** How long after a run a process must have started to count as another one: the clock may be adjusted. */
const REUSE_MARGIN_MS = 60_000;

function ownerGone(
  proc: RecoverDeps["proc"],
  pid: number,
  runStartedAt: string,
): boolean {
  if (pid === proc.pid || !proc.alive(pid)) return true;
  const started = proc.startedAt(pid);
  return (
    started !== null && started > Date.parse(runStartedAt) + REUSE_MARGIN_MS
  );
}

/** Marks the dead runs of this host `interrupted`; returns their ids. */
export function markInterrupted(deps: RecoverDeps): string[] {
  const endedAt = new Date(deps.clock.now()).toISOString();
  const marked: string[] = [];
  for (const run of deps.store.runningRuns()) {
    if (run.pid === null || run.host !== deps.proc.host) continue;
    if (!ownerGone(deps.proc, run.pid, run.startedAt)) continue;
    deps.store.interruptRun(run.id, endedAt);
    marked.push(run.id);
  }
  return marked;
}
