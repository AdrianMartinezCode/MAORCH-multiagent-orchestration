// A node with `for_each` in the engine: one attempt for each item. The domain
// decides which items run and when the node ends (`run-items.ts`); this carries
// that out (semantics.md, "`for_each`").

import type { Attempt, AttemptKey } from "./attempt.ts";
import { type EngineDraft, fresh } from "./engine-plan.ts";
import type { GraphNode, GraphValue } from "./graph.ts";
import type { WorkflowRun } from "./run.ts";
import { giveItems, startItems } from "./run-items.ts";
import type { ForEachNode } from "./run-items-node.ts";

export function isForEachStep(node: GraphNode): node is ForEachNode {
  return (
    (node.kind === "agent" || node.kind === "workflow") &&
    node.forEach !== undefined
  );
}

/** Which item of how many the attempt is for, and the item itself. */
export type ItemSeen = {
  /** 1 for the first. */
  readonly number: number;
  readonly of: number;
  readonly value: GraphValue;
  /** An agent wrote it. */
  readonly data: boolean;
};

export function itemSeen(
  run: WorkflowRun,
  node: GraphNode,
  { execution, item }: AttemptKey,
): ItemSeen | undefined {
  if (item === undefined || !isForEachStep(node)) return;
  const items =
    run.executions.find((e) => e.node === node.id && e.number === execution)
      ?.items ?? [];
  const found = items[item];
  if (!found) return;
  const { over } = node.forEach;
  const data = "node" in over || run.dataParameters.includes(over.parameter);
  return { number: item + 1, of: items.length, value: found.item, data };
}

/** The next attempt for an item: after all that it had in this execution. */
export function nextAttempt(draft: EngineDraft, key: AttemptKey): Attempt {
  const tries = draft
    .all()
    .filter(
      (a) =>
        a.node === key.node &&
        a.execution === key.execution &&
        a.item === key.item,
    )
    .map((a) => a.try);
  // Only the key: `key` may be a whole attempt, with its work.
  const { runId, node, execution, item } = key;
  return fresh({
    runId,
    node,
    execution,
    ...(item !== undefined && { item }),
    try: Math.max(0, ...tries) + 1,
  });
}

/**
 * What follows once the domain has ended the execution of a `for_each`: the
 * nodes after it start, or its owner decides on the whole node.
 */
export function nodeEnded(draft: EngineDraft, key: AttemptKey): void {
  const execution = draft.executionOf(key);
  if (execution?.state === "ended") draft.startDue();
  if (execution?.state !== "held") return;
  const { runId, node } = key;
  const whole = fresh({ runId, node, execution: execution.number, try: 1 });
  const { outcome = "error", outputs, error } = execution;
  draft.hold(whole, {
    kind: "edge",
    on: outcome,
    ...(error !== undefined && { error }),
    ...(outputs && { outputs }),
  });
}

/** Starts the items that have a place, each with an attempt of its own. */
export function startPlaces(draft: EngineDraft, key: AttemptKey): void {
  const execution = draft.executionOf(key);
  if (execution?.state !== "running" || !execution.items) return;
  const { run, started } = startItems(draft.run, key.node);
  draft.move(run);
  for (const { index, resumed } of started) {
    // A released item goes on with its attempt, and one that the owner asked
    // to run again may have it already.
    const has = draft
      .all()
      .some(
        (a) =>
          a.node === key.node &&
          a.execution === execution.number &&
          a.item === index &&
          a.state !== "ended",
      );
    if (resumed || has) continue;
    const { runId, node } = key;
    const item = { runId, node, execution: execution.number, item: index };
    draft.put(nextAttempt(draft, { ...item, try: 1 }));
  }
  nodeEnded(draft, key);
}

/** The node starts: it takes its list, and its first items start. */
export function beginItems(
  draft: EngineDraft,
  node: GraphNode,
  key: AttemptKey,
): void {
  draft.move(giveItems(draft.run, node.id));
  if (draft.executionOf(key)?.state === "running") startPlaces(draft, key);
  else nodeEnded(draft, key);
}

/** Every place that came free is filled again. */
export function fillPlaces(draft: EngineDraft): void {
  for (const { node, number, state, items } of draft.run.executions) {
    if (state !== "running" || !items) continue;
    const runId = draft.view.run.id;
    startPlaces(draft, { runId, node, execution: number, try: 1 });
  }
}
