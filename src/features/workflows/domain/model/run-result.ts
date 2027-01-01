// Whether a run is over, and how it went.

import { activeExecutions, type RunResult, type WorkflowRun } from "./run.ts";

/** Nothing runs, nothing is held and no arrival waits. */
export function isOver(run: WorkflowRun): boolean {
  return activeExecutions(run).length === 0 && run.arrivals.length === 0;
}

const WORST_FIRST: readonly RunResult[] = ["failed", "stopped", "success"];

/**
 * The worst end reached; `stopped` counts when the run was cut short, and is the
 * result when no end was reached. Undefined while the run is not over.
 */
export function runResult(run: WorkflowRun): RunResult | undefined {
  if (!isOver(run)) return undefined;
  const results: RunResult[] = run.graph.nodes.flatMap((n) =>
    n.kind === "end" && run.ends.includes(n.id) ? [n.result] : [],
  );
  if (run.stopped) results.push("stopped");
  return WORST_FIRST.find((r) => results.includes(r)) ?? "stopped";
}
