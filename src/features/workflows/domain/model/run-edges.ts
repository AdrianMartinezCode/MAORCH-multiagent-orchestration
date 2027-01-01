// The edges a node takes when it ends, and what taking them leaves in the run.

import { type ConditionValues, conditionHolds } from "./condition.ts";
import type { GraphEdge } from "./graph.ts";
import { forwardReach } from "./graph-paths.ts";
import {
  type Execution,
  leadsTo,
  maxRunsOf,
  runsOf,
  type WorkflowRun,
} from "./run.ts";
import { sameFindings } from "./run-unchanged.ts";

function sameCount(a: Omit<GraphEdge, "maxTimes">, b: typeof a): boolean {
  return a.from === b.from && a.to === b.to && a.on === b.on;
}

/** A loop edge taken `max_times` already, or into a node at its `max_runs`. */
export function isSpent(run: WorkflowRun, edge: GraphEdge): boolean {
  if (edge.maxTimes === undefined) return false;
  const times = run.counts.find((c) => sameCount(c, edge))?.times ?? 0;
  return (
    times >= edge.maxTimes ||
    runsOf(run, edge.to) >= maxRunsOf(run.graph, edge.to)
  );
}

/** What `when` reads: each node's outputs are those of its last execution. */
function valuesOf(run: WorkflowRun): ConditionValues {
  const done = run.executions.filter(
    (e) => e.state === "ended" || e.outputs !== undefined,
  );
  return {
    parameters: run.parameters,
    outputs: Object.fromEntries(done.map((e) => [e.node, e.outputs])),
  };
}

/** The edges of `node` on `on` whose `when` holds, or else the `else` ones. */
function edgesOn(
  run: WorkflowRun,
  node: string,
  on: string,
): readonly GraphEdge[] {
  const values = valuesOf(run);
  const all = run.graph.edges.filter((e) => e.from === node && e.on === on);
  const taken = all.filter(
    (e) => !e.else && (!e.when || conditionHolds(e.when, values)),
  );
  return taken.length > 0 ? taken : all.filter((e) => e.else);
}

/**
 * The edges that `execution` takes on `on`. A due loop edge gives way to an
 * `unchanged` edge when its list is as it was, or to `exhausted` when spent.
 * `run` already holds the outcome and outputs of `execution`.
 */
export function chooseEdges(
  run: WorkflowRun,
  execution: Execution,
  on: string,
): readonly GraphEdge[] {
  const { node, number } = execution;
  const edges = edgesOn(run, node, on);
  const loops = edges.filter((e) => e.maxTimes !== undefined);
  if (loops.length === 0) return edges;
  const instead = (
    dropped: readonly GraphEdge[],
    other: readonly GraphEdge[],
  ) => [
    ...edges.filter((e) => !dropped.includes(e)),
    ...other.filter((e) => !isSpent(run, e)),
  ];

  const before = run.executions.find(
    (e) => e.node === node && e.number === number - 1,
  );
  const unchanged = edgesOn(run, node, "unchanged").filter(
    ({ output }) =>
      output !== undefined &&
      sameFindings(before?.outputs?.[output], execution.outputs?.[output]),
  );
  if (unchanged.length > 0) return instead(loops, unchanged);

  const spent = loops.filter((e) => isSpent(run, e));
  if (spent.length === 0) return edges;
  return instead(spent, edgesOn(run, node, "exhausted"));
}

/**
 * Counts the edges, stores their arrivals and marks every node that `from` could
 * have led to by forward edges and now cannot. No edge may go to `$owner`.
 */
export function takeEdges(
  run: WorkflowRun,
  from: string,
  edges: readonly GraphEdge[],
): WorkflowRun {
  const counts = [...run.counts];
  for (const edge of edges) {
    const at = counts.findIndex((c) => sameCount(c, edge));
    const times = (counts[at]?.times ?? 0) + 1;
    const count = { from, to: edge.to, on: edge.on, times };
    if (at < 0) counts.push(count);
    else counts[at] = count;
  }
  const arrivals = edges.map((e) => ({
    to: e.to,
    from,
    loop: e.maxTimes !== undefined,
  }));
  const marks = [...forwardReach(run.graph, from)]
    .filter(
      (at) =>
        at !== from &&
        !edges.some((e) => leadsTo(run.graph, e.to, at)) &&
        !run.marks.some((m) => m.at === at && m.from === from),
    )
    .map((at) => ({ at, from }));
  return {
    ...run,
    counts,
    arrivals: [...run.arrivals, ...arrivals],
    marks: [...run.marks, ...marks],
  };
}
