// Interrupted runs (ADR 0162 §6): a run is `running` while its process works on
// it. When the server starts, a run of this host whose process is gone will never
// finish, so it is marked `interrupted`. A live pid, another host's run and a run
// from before v21 (no pid) are left alone.
import type { Clock } from "../../../core/shared/clock.ts";
import type { EvalRunRepository } from "../ports/out/eval-run.repository.ts";

export type RecoverDeps = {
  evalRuns: Pick<EvalRunRepository, "running" | "interrupt">;
  clock: Pick<Clock, "now">;
  /** This process: its host name, and whether another pid is alive. */
  proc: { host: string; alive(pid: number): boolean };
};

/** Marks the dead runs of this host `interrupted`; returns their ids. */
export function markInterrupted(deps: RecoverDeps): string[] {
  const endedAt = new Date(deps.clock.now()).toISOString();
  const marked: string[] = [];
  for (const run of deps.evalRuns.running()) {
    if (run.pid === null || run.host !== deps.proc.host) continue;
    if (deps.proc.alive(run.pid)) continue;
    deps.evalRuns.interrupt(run.id, endedAt);
    marked.push(run.id);
  }
  return marked;
}
