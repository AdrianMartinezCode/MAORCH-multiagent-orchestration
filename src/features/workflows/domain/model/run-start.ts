// Starting a run, and the start rule: which nodes are due
// (docs/plan/workflow-graphs/semantics.md, "Running").

import type { Graph, GraphNode } from "./graph.ts";
import {
  activeExecutions,
  type DroppedJoin,
  leadsTo,
  maxExecutionsOf,
  type RunValues,
  runsOf,
  type WorkflowRun,
} from "./run.ts";

/** A new run: one arrival at the start, nothing running yet. */
export function startRun(graph: Graph, parameters: RunValues): WorkflowRun {
  return {
    graph,
    parameters,
    arrivals: [{ to: graph.start, loop: false }],
    marks: [],
    executions: [],
    counts: [],
    ends: [],
    dropped: [],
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
 * The run after `node` takes its arrivals: it starts, drops them or meets the
 * cap. Undefined when it has none, or something that moves can still reach it.
 */
function takeArrivals(
  run: WorkflowRun,
  node: GraphNode,
): WorkflowRun | undefined {
  const { graph } = run;
  const mine = run.arrivals.filter((a) => a.to === node.id);
  if (mine.length === 0) return undefined;
  const loop = mine.some((a) => a.loop);
  const blocked =
    activeExecutions(run).some(
      (e) =>
        leadsTo(graph, e.node, node.id) ||
        (loop && leadsTo(graph, node.id, e.node)),
    ) ||
    run.arrivals.some((a) => a.to !== node.id && leadsTo(graph, a.to, node.id));
  if (blocked) return undefined;

  // A new round: what earlier ones left from this node and after it goes.
  const stale = (from: string | undefined) =>
    loop && from !== undefined && leadsTo(graph, node.id, from);
  const join = node.kind === "end" ? "some" : node.join;
  const turnedAway =
    !loop && join === "all" ? run.marks.filter((m) => m.at === node.id) : [];
  const taken: WorkflowRun = {
    ...run,
    arrivals: run.arrivals.filter(
      (a) => a.to !== node.id && (a.loop || !stale(a.from)),
    ),
    marks: run.marks.filter((m) => m.at !== node.id && !stale(m.from)),
  };

  if (turnedAway.length > 0) {
    const dropped: DroppedJoin = {
      at: node.id,
      arrivedFrom: mine.flatMap((a) => a.from ?? []),
      turnedAway: turnedAway.map((m) => m.from),
    };
    return { ...taken, dropped: [...taken.dropped, dropped] };
  }
  if (node.kind === "end") {
    if (taken.ends.includes(node.id)) return taken;
    return { ...taken, ends: [...taken.ends, node.id] };
  }
  if (taken.executions.length >= maxExecutionsOf(graph)) {
    return { ...taken, stopped: "cap" };
  }
  const number = runsOf(taken, node.id) + 1;
  return {
    ...taken,
    executions: [
      ...taken.executions,
      { node: node.id, number, state: "running" },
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
    dropped: next.dropped.slice(run.dropped.length),
  };
}
