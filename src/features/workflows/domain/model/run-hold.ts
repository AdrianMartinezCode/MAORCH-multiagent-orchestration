// Held nodes: waiting for the owner, an answer or an approval.

import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import { OWNER } from "./graph.ts";
import {
  activeExecutions,
  type Execution,
  executionsUsed,
  type HoldReason,
  maxExecutionsOf,
  maxRunsOf,
  type RunValues,
  runsOf,
  type WorkflowRun,
  withExecution,
} from "./run.ts";
import { edgesOn, isSpent, takeEdges } from "./run-edges.ts";
import { outputProblems } from "./run-outputs.ts";

function active(run: WorkflowRun, node: string): Execution {
  const found = activeExecutions(run).find((e) => e.node === node);
  if (!found) throw new InvalidRunStepError(`node ${node} is not running`);
  return found;
}

function moved(
  execution: Execution,
  state: Execution["state"],
  heldFor?: HoldReason,
): Execution {
  const { heldFor: _, ...rest } = execution;
  return heldFor ? { ...rest, state, heldFor } : { ...rest, state };
}

/** The running execution of `node` now waits. */
export function holdNode(
  run: WorkflowRun,
  node: string,
  heldFor: HoldReason,
): WorkflowRun {
  const execution = active(run, node);
  if (execution.state !== "running") {
    throw new InvalidRunStepError(`node ${node} is already held`);
  }
  return withExecution(run, moved(execution, "held", heldFor));
}

/** A held execution that has no outcome and no error runs again. */
export function releaseNode(run: WorkflowRun, node: string): WorkflowRun {
  const execution = active(run, node);
  if (execution.state !== "held") {
    throw new InvalidRunStepError(`node ${node} is not held`);
  }
  if (execution.outcome !== undefined || execution.error !== undefined) {
    throw new InvalidRunStepError(
      `node ${node} already returned; its owner decides what happens`,
    );
  }
  return withExecution(run, moved(execution, "running"));
}

/** What the owner decides on a node held for them. */
export type Decision =
  /**
   * Take every edge of `on` that does not lead to `$owner`. `outputs` are for a
   * node that returned none.
   */
  | {
      readonly kind: "take";
      readonly on: string;
      readonly outputs?: RunValues;
    }
  | { readonly kind: "again" }
  /** The node ends and takes no edge. */
  | { readonly kind: "skip" }
  /** The whole run ends. */
  | { readonly kind: "end" };

function endRun(run: WorkflowRun): WorkflowRun {
  const executions = run.executions.map((e) =>
    e.state === "ended" ? e : ended(e),
  );
  return { ...run, executions, arrivals: [], marks: [], stopped: "owner" };
}

function takeOutcome(
  run: WorkflowRun,
  execution: Execution,
  on: string,
  outputs: RunValues | undefined,
): WorkflowRun {
  const { node } = execution;
  const returned = Object.keys(execution.outputs ?? {}).length > 0;
  if (outputs && returned) {
    throw new InvalidRunStepError(`node ${node} returned its outputs already`);
  }
  const found = run.graph.nodes.find((n) => n.id === node);
  // Nothing relies on a node that failed, so `error` needs no outputs.
  const due = !returned && (outputs !== undefined || on !== "error");
  const problems = found && due ? outputProblems(found, outputs ?? {}) : [];
  if (problems.length > 0) {
    throw new InvalidRunStepError(
      `node ${node} needs its outputs with the decision: ${problems.join("; ")}`,
    );
  }
  // Stored first, so that `when` can read what the owner gave.
  const given = outputs ? { ...execution, outputs } : execution;
  const stored = withExecution(run, given);
  const edges = edgesOn(stored, node, on).filter((e) => e.to !== OWNER);
  if (edges.length === 0) {
    throw new InvalidRunStepError(`node ${node} has no edge to take on ${on}`);
  }
  const spent = edges.find((e) => isSpent(stored, e));
  if (spent) {
    throw new InvalidRunStepError(
      `the loop edge ${node} -${on}-> ${spent.to} is spent: ` +
        "it was taken max_times times, or its target is at max_runs",
    );
  }
  return takeEdges(stored, given, edges);
}

/** Ends the execution without an edge, marking nothing. */
function ended(execution: Execution): Execution {
  return { ...moved(execution, "ended"), took: [] };
}

function runAgain(run: WorkflowRun, execution: Execution): WorkflowRun {
  const { node } = execution;
  const runs = runsOf(run, node);
  if (
    runs >= maxRunsOf(run.graph, node) ||
    executionsUsed(run) >= maxExecutionsOf(run.graph)
  ) {
    throw new InvalidRunStepError(`node ${node} cannot run again: a cap`);
  }
  const closed = withExecution(run, ended(execution));
  return {
    ...closed,
    executions: [
      ...closed.executions,
      {
        node,
        number: runs + 1,
        arrivedFrom: execution.arrivedFrom,
        state: "running",
      },
    ],
  };
}

export function decideNode(
  run: WorkflowRun,
  node: string,
  decision: Decision,
): WorkflowRun {
  const execution = active(run, node);
  if (execution.heldFor !== "owner") {
    throw new InvalidRunStepError(`node ${node} is not held for its owner`);
  }
  switch (decision.kind) {
    case "take":
      return takeOutcome(run, execution, decision.on, decision.outputs);
    case "again":
      return runAgain(run, execution);
    case "skip":
      return takeEdges(run, execution, []);
    case "end":
      return endRun(run);
  }
}
