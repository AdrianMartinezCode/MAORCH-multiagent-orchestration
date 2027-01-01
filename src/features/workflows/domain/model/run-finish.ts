// A node ended or failed.

import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import { OWNER } from "./graph.ts";
import {
  activeExecutions,
  type Execution,
  type RunValues,
  type WorkflowRun,
  withExecution,
} from "./run.ts";
import { chooseEdges, takeEdges } from "./run-edges.ts";
import { outputProblems } from "./run-outputs.ts";

function running(run: WorkflowRun, node: string): Execution {
  const found = activeExecutions(run).find((e) => e.node === node);
  if (found?.state !== "running") {
    throw new InvalidRunStepError(`node ${node} is not running`);
  }
  return found;
}

/**
 * Stores what `execution` returned and takes its edges. One to `$owner`, or an
 * error that has none, holds the node instead, and nothing else is taken.
 */
function close(
  run: WorkflowRun,
  execution: Execution,
  on: string,
): WorkflowRun {
  const stored = withExecution(run, execution);
  const edges = chooseEdges(stored, execution, on);
  const toOwner =
    edges.some((e) => e.to === OWNER) || (on === "error" && edges.length === 0);
  if (toOwner) {
    return withExecution(stored, {
      ...execution,
      state: "held",
      heldFor: "owner",
    });
  }
  return takeEdges(stored, execution, edges);
}

/** The running execution of `node` ended with one of its outcomes. */
export function finishNode(
  run: WorkflowRun,
  node: string,
  outcome: string,
  outputs: RunValues = {},
): WorkflowRun {
  const execution = running(run, node);
  const found = run.graph.nodes.find((n) => n.id === node);
  if (!found || found.kind === "end") {
    throw new InvalidRunStepError(`node ${node} returns nothing`);
  }
  // A `for_each` of which every item failed, where that is allowed.
  const allFailed =
    execution.items?.length &&
    execution.items.every((i) => i.error !== undefined);
  const outcomes = allFailed ? ["error"] : found.outcomes;
  const problems = [
    ...(outcomes.includes(outcome)
      ? []
      : [`it has no outcome ${outcome} (use one of: ${outcomes.join(", ")})`]),
    ...outputProblems(found, outputs),
  ];
  if (problems.length > 0) {
    throw new InvalidRunStepError(`node ${node}: ${problems.join("; ")}`);
  }
  return close(run, { ...execution, outcome, outputs }, outcome);
}

/** The running execution of `node` failed after its retries. */
export function failNode(
  run: WorkflowRun,
  node: string,
  error: string,
): WorkflowRun {
  return close(run, { ...running(run, node), error }, "error");
}
