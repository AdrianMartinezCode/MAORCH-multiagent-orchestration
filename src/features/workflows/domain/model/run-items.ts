// `for_each`: a node runs once per item of a list and stays one execution
// (docs/plan/workflow-graphs/semantics.md, "`for_each`"). The caller gives the
// started node its list, and calls `startItems` after that and after every step
// of an item (`run-item-steps.ts`); once the node has ended, `startDue`.

import { InvalidRunStepError } from "../errors/invalid-run-step.error.ts";
import { ForEach, type GraphValue } from "./graph.ts";
import {
  executionsUsed,
  maxExecutionsOf,
  outputValue,
  type RunItem,
  returnedExecutions,
  type WorkflowRun,
  withExecution,
} from "./run.ts";
import { failNode } from "./run-finish.ts";
import { inputsOf, type NodeInput } from "./run-inputs.ts";
import {
  endIfDone,
  failureStops,
  freePlaces,
  givenItems,
  itemAt,
  runningForEach,
} from "./run-items-node.ts";

export type StartedItems = {
  readonly run: WorkflowRun;
  readonly started: readonly {
    /** 0 for the first item of the list. */
    readonly index: number;
    readonly runs: number;
    /** A released run goes on; otherwise a new one begins. */
    readonly resumed: boolean;
  }[];
};

/** Empty when the source is missing or holds no list. */
function listOf(run: WorkflowRun, over: ForEach["over"]): GraphValue[] {
  const value =
    "parameter" in over
      ? Object.hasOwn(run.parameters, over.parameter)
        ? run.parameters[over.parameter]
        : undefined
      : outputValue(
          returnedExecutions(run).findLast((e) => e.node === over.node),
          over.output,
        );
  return Array.isArray(value) ? [...value] : [];
}

/** Gives the started node its list. With no items the node ends at once. */
export function giveItems(run: WorkflowRun, node: string): WorkflowRun {
  const { found, execution } = runningForEach(run, node);
  if (execution.items) {
    throw new InvalidRunStepError(`node ${node} has its items already`);
  }
  const list = listOf(run, found.forEach.over);
  const most = ForEach.maxOf(found.forEach);
  const items: RunItem[] = list
    .slice(0, most)
    .map((item) => ({ item, state: "waiting", runs: 0 }));
  const given = { ...execution, items, leftOut: list.slice(most) };
  return endIfDone(withExecution(run, given), found);
}

/**
 * Starts the waiting items that have a place, in their order. At the cap on
 * executions, those that never ran are left out and the run is cut short; a node
 * of which all were left out fails.
 */
export function startItems(run: WorkflowRun, node: string): StartedItems {
  const { found, execution, items } = givenItems(run, node);
  const stops = failureStops(found, items);
  const list = [...items];
  const started: StartedItems["started"][number][] = [];
  let free = freePlaces(found, items);
  let used = executionsUsed(run);
  // From here on, the cap leaves the items out: none of them ever ran.
  let cut = list.length;
  for (const [index, { queued, ...item }] of items.entries()) {
    if (free <= 0) break;
    if (item.state !== "waiting") continue;
    if (!queued) {
      if (stops) continue;
      if (used >= maxExecutionsOf(run.graph)) {
        cut = index;
        break;
      }
      used += 1;
    }
    const runs = queued ? item.runs : item.runs + 1;
    list[index] = { ...item, state: "running", runs };
    started.push({ index, runs, resumed: queued === "resume" });
    free -= 1;
  }
  const next = withExecution(run, {
    ...execution,
    items: list.slice(0, cut),
    leftOut: [
      ...list.slice(cut).map((i) => i.item),
      ...(execution.leftOut ?? []),
    ],
  });
  const marked: WorkflowRun =
    cut < list.length ? { ...next, stopped: "cap" } : next;
  if (cut === 0 && list.length > 0) {
    const error = `the cap of ${maxExecutionsOf(run.graph)} executions in a run left out every item of its for_each, so nothing was done`;
    return { run: failNode(marked, node, error), started };
  }
  return { run: endIfDone(marked, found), started };
}

/** The inputs of the node for one item: that one whole, as data. */
export function itemInputs(
  run: WorkflowRun,
  node: string,
  index: number,
): readonly NodeInput[] {
  const { found, item } = itemAt(run, node, index);
  return [
    ...inputsOf(run, found),
    { name: "item", item: true, value: item.item },
  ];
}
