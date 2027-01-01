/** One suite run's row (`eval_runs`, ADR 0162 §6); the run view shows it as it is. */
export type EvalRun = {
  readonly id: string;
  /** An agent id or `team:<id>`. */
  readonly target: string;
  /** `regression`, `capability` or `holdout`. */
  readonly suite: string;
  /** The kind of the suite's cases. */
  readonly kind: "regression" | "capability";
  /**
   * The commit the cases came from: the ref's, or the checkout's HEAD (ADR 0168).
   * `dirty` is whether the target's folder has uncommitted changes; a ref is never dirty.
   */
  readonly gitSha: string | null;
  readonly dirty: boolean;
  /** The git ref the cases were read from; absent for a run of the checkout. */
  readonly ref?: string;
  /** The tree of `gitSha`; absent for a run from before version 22. */
  readonly tree?: string;
  /** Trials per case the run asked for. */
  readonly trials: number;
  /** `running`, `completed`, `stopped` (run budget spent), `canceled` (its starter stopped it), `error` or `interrupted` (its process died). */
  readonly status: string;
  readonly costUsd: number;
  readonly createdBy: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
  /** The process and host that started the run; null for a run from before version 21. */
  readonly pid: number | null;
  readonly host: string | null;
  /** What the evals team concluded from this run (`conclude_run`); absent until it writes one. */
  readonly conclusions?: string;
};

/** How long after a run a process must have started to count as another one: the clock may be adjusted. */
const REUSE_MARGIN_MS = 60_000;

/** This process, and what was read of the run's. */
type ProcessesSeen = {
  host: string;
  pid: number;
  /** Whether the run's pid is a live process. */
  alive: boolean;
  /** When that process started; null when it is not live or this is unknown. */
  startedAt: number | null;
};

/**
 * Whether a `running` run will never finish: one of this host whose process is
 * gone. It is gone when its pid is dead, is this server's own (a starting server
 * owns no run yet) or now belongs to a process started after the run. Another
 * host's run and one with no pid (before v21) are left alone.
 */
export function isDeadRun(
  { pid, host, startedAt }: EvalRun,
  seen: ProcessesSeen,
): boolean {
  if (pid === null || host !== seen.host) return false;
  if (pid === seen.pid || !seen.alive) return true;
  return (
    seen.startedAt !== null &&
    seen.startedAt > Date.parse(startedAt) + REUSE_MARGIN_MS
  );
}

/** Who is still to hear how a run ended (`eval_run_waits`, ADR 0198). */
export type EvalRunWait = {
  readonly runId: string;
  /** The thread the run was started from: a task's or any other. */
  readonly thread: string;
  /** The agent that started it. */
  readonly agent: string;
};
