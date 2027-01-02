// The edges a node takes when it ends, and what taking them leaves in the run.

import { type ConditionValues, conditionHolds } from "./condition.ts";
import type { Graph, GraphEdge } from "./graph.ts";
import { forwardReach } from "./graph-paths.ts";
import {
  type Execution,
  leadsTo,
  type Mark,
  maxRunsOf,
  returnedExecutions,
  runsOf,
  type TakenEdge,
  type WorkflowRun,
  withExecution,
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
  return {
    parameters: run.parameters,
    outputs: Object.fromEntries(
      returnedExecutions(run).map((e) => [e.node, e.outputs]),
    ),
  };
}

/** The edges of `node` on `on` whose `when` holds, or else the `else` ones. */
export function edgesOn(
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

/** The nodes forward of `from` that none of the edges `took` leads to. */
function notLedTo(
  graph: Graph,
  from: string,
  took: readonly TakenEdge[],
): readonly string[] {
  return [...forwardReach(graph, from)].filter(
    (at) => at !== from && !took.some((e) => leadsTo(graph, e.to, at)),
  );
}

/**
 * The edges that the last execution of `from` took, less those into `dropping`
 * and those an earlier drop lost, until its join runs: its mark at that join
 * says so.
 */
export function edgesKept(
  run: WorkflowRun,
  from: string,
  dropping?: string,
): readonly TakenEdge[] {
  const lost = new Set(
    run.marks.filter((m) => m.from === from && m.via === m.at).map((m) => m.at),
  );
  const last = run.executions.findLast((e) => e.node === from);
  return (last?.took ?? []).filter((e) => e.to !== dropping && !lost.has(e.to));
}

export function withMarks(
  run: WorkflowRun,
  added: readonly Mark[],
): WorkflowRun {
  const marks = [...run.marks];
  for (const a of added) {
    const known = marks.some(
      (m) => m.at === a.at && m.from === a.from && m.via === a.via,
    );
    if (!known) marks.push(a);
  }
  return { ...run, marks };
}

/**
 * Judges again each of `senders`, whose arrival `join` dropped, as if it had not
 * taken that edge. Each is marked at `join` itself, also one with another way
 * there: that mark records the lost arrival.
 */
export function turnAway(
  run: WorkflowRun,
  join: string,
  senders: readonly string[],
): WorkflowRun {
  const added = senders.flatMap((from) =>
    [join, ...notLedTo(run.graph, from, edgesKept(run, from, join))].map(
      (at) => ({ at, from, via: join }),
    ),
  );
  return withMarks(run, added);
}

/**
 * Ends `execution` with the edges it takes: counts them, stores their arrivals
 * and marks every node it could have led to by forward edges and now cannot. No
 * edge may go to `$owner`.
 */
export function takeEdges(
  run: WorkflowRun,
  execution: Execution,
  edges: readonly GraphEdge[],
): WorkflowRun {
  const from = execution.node;
  const took = edges.map(({ to, on }) => ({ to, on }));
  const { heldFor: _, ...rest } = execution;
  const ended = withExecution(run, { ...rest, state: "ended", took });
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
  const marks = notLedTo(run.graph, from, took).map((at) => ({ at, from }));
  return withMarks(
    { ...ended, counts, arrivals: [...run.arrivals, ...arrivals] },
    marks,
  );
}
