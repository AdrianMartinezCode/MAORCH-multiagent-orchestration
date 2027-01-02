// Starting a run, and the start rule: which nodes are due
// (docs/plan/workflow-graphs/semantics.md, "Running").

import type { Graph, GraphNode } from "./graph.ts";
import {
  activeExecutions,
  atCap,
  type DroppedJoin,
  leadsTo,
  type RunValues,
  runsOf,
  type WorkflowRun,
} from "./run.ts";
import { turnAway, withMarks } from "./run-edges.ts";
import { givenBack, marksLeftByRound } from "./run-round.ts";

/** A new run: one arrival at the start, nothing running yet. */
export function startRun(
  graph: Graph,
  parameters: RunValues,
  dataParameters: readonly string[] = [],
): WorkflowRun {
  return {
    graph,
    parameters,
    dataParameters,
    revision: 0,
    arrivals: [{ to: graph.start, loop: false }],
    marks: [],
    executions: [],
    counts: [],
    ends: [],
    dropped: [],
    countedElsewhere: 0,
  };
}

export type Started = {
  readonly run: WorkflowRun;
  /** The executions that began, now `running`. */
  readonly started: readonly {
    readonly node: string;
    readonly number: number;
  }[];
  /** The joins that dropped their arrivals in this step. */
  readonly dropped: readonly DroppedJoin[];
};

/**
 * The run after `node` takes its arrivals: it starts or drops them. Undefined
 * when it has none, something that moves can still reach it, or the cap holds it
 * back.
 */
function takeArrivals(
  run: WorkflowRun,
  node: GraphNode,
): WorkflowRun | undefined {
  const { graph } = run;
  const waiting = run.arrivals.filter((a) => a.to === node.id);
  if (waiting.length === 0) return undefined;
  const loop = waiting.some((a) => a.loop);
  const active = activeExecutions(run);
  // Once nothing runs, what the cap holds back keeps no end from being reached.
  const pastWaiting = node.kind === "end" && active.length === 0 && atCap(run);
  const blocked =
    active.some(
      (e) =>
        leadsTo(graph, e.node, node.id) ||
        (loop && leadsTo(graph, node.id, e.node)),
    ) ||
    (!pastWaiting &&
      run.arrivals.some(
        (a) => a.to !== node.id && leadsTo(graph, a.to, node.id),
      ));
  if (blocked) return undefined;

  // A new round: what drops took from outside it waits at the joins again, and
  // what earlier rounds left from this node and after it goes.
  const round = loop ? givenBack(run, node.id) : run;
  const mine = round.arrivals.filter((a) => a.to === node.id);
  const stale = (from: string | undefined) =>
    loop && from !== undefined && leadsTo(graph, node.id, from);
  const join = node.kind === "end" ? "some" : node.join;
  // The node's own drop marks it too, which only records the edges it lost.
  const turnedAway =
    !loop && join === "all"
      ? run.marks.filter((m) => m.at === node.id && m.via !== node.id)
      : [];
  const arrivals = round.arrivals.filter(
    (a) => a.to !== node.id && (a.loop || !stale(a.from)),
  );
  const arrivedFrom = [...new Set(mine.flatMap((a) => a.from ?? []))];

  // The marks stay: only a new round, or the run of a drop's join, removes one.
  if (turnedAway.length > 0) {
    const dropped: DroppedJoin = {
      at: node.id,
      arrivedFrom,
      turnedAway: [...new Set(turnedAway.map((m) => m.from))],
    };
    return turnAway(
      { ...run, arrivals, dropped: [...run.dropped, dropped] },
      node.id,
      dropped.arrivedFrom,
    );
  }
  // A node that the cap holds back leaves its arrivals where they are.
  if (node.kind !== "end" && atCap(run)) return undefined;
  const cleared: WorkflowRun = {
    ...round,
    arrivals,
    marks: round.marks.filter(
      (m) => m.at !== node.id && m.via !== node.id && !stale(m.from),
    ),
  };
  const taken = loop
    ? withMarks(cleared, marksLeftByRound(round, node.id))
    : cleared;
  if (node.kind === "end") {
    if (taken.ends.includes(node.id)) return taken;
    return { ...taken, ends: [...taken.ends, node.id] };
  }
  const number = runsOf(taken, node.id) + 1;
  return {
    ...taken,
    executions: [
      ...taken.executions,
      { node: node.id, number, arrivedFrom, state: "running" },
    ],
  };
}

/**
 * Starts every node that is due and drops the arrivals of the joins whose
 * branch turned away, until nothing changes. A due end node is reached at once.
 */
export function startDue(run: WorkflowRun): Started {
  let next = run;
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of run.graph.nodes) {
      const after = takeArrivals(next, node);
      if (after) {
        next = after;
        changed = true;
      }
    }
  }
  return {
    run: next,
    started: next.executions
      .slice(run.executions.length)
      .map(({ node, number }) => ({ node, number })),
    // Not a slice: a round removes the drops that it gives back.
    dropped: next.dropped.filter((d) => !run.dropped.includes(d)),
  };
}
