// Whether a run is over, and how it went.

import {
  activeExecutions,
  atCap,
  type RunResult,
  type WorkflowRun,
} from "./run.ts";

/**
 * Nothing runs, nothing is held, and all that waits is held back by the cap,
 * which holds no end back.
 */
export function isOver(run: WorkflowRun): boolean {
  if (activeExecutions(run).length > 0) return false;
  if (run.arrivals.length === 0) return true;
  const ends = new Set(
    run.graph.nodes.flatMap((n) => (n.kind === "end" ? [n.id] : [])),
  );
  return atCap(run) && run.arrivals.every((a) => !ends.has(a.to));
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
  // An arrival that still waits in a run that is over was held back by the cap.
  if (run.stopped || run.arrivals.length > 0) results.push("stopped");
  return WORST_FIRST.find((r) => results.includes(r)) ?? "stopped";
}
