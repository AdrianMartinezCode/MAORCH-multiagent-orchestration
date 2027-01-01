// A held-out case is never shown (ADR 0167): the one rule that says which tasks
// are a held-out run's.

import { evalRunOf } from "./eval-caller.ts";

type Requested = { requestedBy: string };

/** The runs whose trials asked for a task of the chain: the suites to read. */
export function runsOfChain(chain: readonly Requested[]): string[] {
  const runs = chain.map((t) => evalRunOf(t.requestedBy));
  return [...new Set(runs.filter((id) => id !== null))];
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
    const run = evalRunOf(t.requestedBy);
    return run !== null && suites.get(run) === "holdout";
  });
}
