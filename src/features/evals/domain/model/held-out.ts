// A held-out case is never shown (ADR 0167): the one rule that says which tasks
// are a held-out run's.

const EVAL_CALLER = "evals:";

type Requested = { requestedBy: string };

const runOf = (task: Requested): string | null =>
  task.requestedBy.startsWith(EVAL_CALLER)
    ? task.requestedBy.slice(EVAL_CALLER.length)
    : null;

/** The runs whose trials asked for a task of the chain: the suites to read. */
export function runsOfChain(chain: readonly Requested[]): string[] {
  return [...new Set(chain.map(runOf).filter((id) => id !== null))];
}

/**
 * Whether a task is held out: one of its chain (itself and the tasks above it)
 * was requested by a run of the holdout suite. `suites` holds the suite of each
 * run of the chain, null for an unknown run.
 */
export function heldOut(
  chain: readonly Requested[],
  suites: ReadonlyMap<string, string | null>,
): boolean {
  return chain.some((t) => {
    const run = runOf(t);
    return run !== null && suites.get(run) === "holdout";
  });
}
