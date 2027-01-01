// What the steps of a `for_each` share: the node, its items and its end. When the
// last item has ended, the node finishes or fails as any node does, so edges,
// marks and counts are handled there.

import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import {
  type AgentNode,
  type ForEach,
  GRAPH_CAPS,
  type WorkflowNode,
} from "./graph.ts";
import { activeExecutions, type RunItem, type WorkflowRun } from "./run.ts";
import { failNode, finishNode } from "./run-finish.ts";

export type ForEachNode = (AgentNode | WorkflowNode) & {
  readonly forEach: ForEach;
};

/** The node and its running execution. */
export function runningForEach(run: WorkflowRun, node: string) {
  const found = run.graph.nodes.find((n) => n.id === node);
  if (
    (found?.kind !== "agent" && found?.kind !== "workflow") ||
    !found.forEach
  ) {
    throw new InvalidRunStepError(`node ${node} has no for_each`);
  }
  const execution = activeExecutions(run).find((e) => e.node === node);
  if (execution?.state !== "running") {
    throw new InvalidRunStepError(`node ${node} is not running`);
  }
  const typed: ForEachNode = { ...found, forEach: found.forEach };
  return { found: typed, execution };
}

/** As `runningForEach`, for a node that was given its list. */
export function givenItems(run: WorkflowRun, node: string) {
  const { found, execution } = runningForEach(run, node);
  const { items } = execution;
  if (!items) {
    throw new InvalidRunStepError(`node ${node} was not given its items`);
  }
  return { found, execution, items };
}

export function itemAt(run: WorkflowRun, node: string, index: number) {
  const step = givenItems(run, node);
  const item = step.items[index];
  if (!item) {
    throw new InvalidRunStepError(`node ${node} has no item ${index + 1}`);
  }
  return { ...step, index, item };
}

/** How many more items may run side by side. */
export function freePlaces(
  node: ForEachNode,
  items: readonly RunItem[],
): number {
  const atOnce = Math.min(node.forEach.atOnce ?? 1, GRAPH_CAPS.forEachItems);
  return atOnce - items.filter((i) => i.state === "running").length;
}

/** An item failed that may not: no new one starts and the node fails. */
export function failureStops(
  node: ForEachNode,
  items: readonly RunItem[],
): boolean {
  return (
    !node.forEach.allowFailedItems && items.some((i) => i.error !== undefined)
  );
}

/** The run, with the node ended if no item of it has anything left to do. */
export function endIfDone(run: WorkflowRun, node: ForEachNode): WorkflowRun {
  const { execution, items } = givenItems(run, node.id);
  const stops = failureStops(node, items);
  const open = items.some(
    (i) =>
      i.state === "running" ||
      i.state === "held" ||
      (i.state === "waiting" && (i.queued !== undefined || !stops)),
  );
  if (open) return run;

  const failed = items.flatMap(({ item, error }, index) =>
    error === undefined ? [] : [{ item, error, index }],
  );
  if (stops) {
    const errors = failed.map((f) => `item ${f.index + 1} failed: ${f.error}`);
    return failNode(run, node.id, errors.join("; "));
  }
  const results = items.flatMap(({ item, outcome, outputs = {} }) =>
    outcome === undefined ? [] : [{ item, outcome, outputs }],
  );
  // Outcomes are listed from best to worst; with no items it is the best.
  const worst = Math.max(
    0,
    ...results.map((r) => node.outcomes.indexOf(r.outcome)),
  );
  const outcome =
    failed.length > 0 && results.length === 0 ? "error" : node.outcomes[worst];
  const listed = failed.map(({ item, error }) => ({ item, error }));
  return finishNode(run, node.id, outcome as string, {
    results,
    left_out: execution.leftOut ?? [],
    ...(node.forEach.allowFailedItems ? { failed_items: listed } : {}),
  });
}
