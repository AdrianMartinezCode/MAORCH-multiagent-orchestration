// A held-out case is never shown (ADR 0167): the one rule that says which tasks
// are a held-out run's.

const EVAL_CALLER = "evals:";

/**
 * Whether a task is held out: one of its chain (itself and the tasks above it)
 * was requested by a run of the holdout suite. `suiteOf` answers the suite of a
 * run, or null for an unknown run.
 */
export function heldOut(
  chain: readonly { requestedBy: string }[],
  suiteOf: (runId: string) => string | null,
): boolean {
  return chain.some((t) => {
    if (!t.requestedBy.startsWith(EVAL_CALLER)) return false;
    return suiteOf(t.requestedBy.slice(EVAL_CALLER.length)) === "holdout";
  });
}
