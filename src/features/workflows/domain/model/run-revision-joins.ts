// The work that a new graph would cut off from a `join: all`
// (docs/plan/workflow-graphs/semantics.md, "Revising").

import type { Graph } from "./graph.ts";
import { atNode, type GraphProblem } from "./graph-check-problem.ts";
import {
  activeExecutions,
  joinsAll,
  leadsTo,
  type WorkflowRun,
} from "./run.ts";

/** A node that has not ended and holds work, and the nodes it came from. */
type Carrier = { readonly node: string; readonly from: readonly string[] };

/**
 * The nodes whose arrivals began an execution of `node`, less those that it
 * leads to: they came by a loop edge, and that round does their work again.
 */
function behind(
  run: WorkflowRun,
  node: string,
  arrivedFrom: readonly string[],
): readonly string[] {
  return arrivedFrom.filter((from) => !leadsTo(run.graph, node, from));
}

/** Every waiting arrival and active execution; `join` itself only waiting. */
function carriers(run: WorkflowRun, join: string): readonly Carrier[] {
  return [
    ...run.arrivals.map((a) => ({
      node: a.to,
      from: a.from === undefined ? [] : [a.from],
    })),
    ...activeExecutions(run)
      .filter((e) => e.node !== join)
      .map((e) => ({
        node: e.node,
        from: behind(run, e.node, e.arrivedFrom),
      })),
  ];
}

/**
 * `from`, and the nodes whose work went into them, among the nodes that ran
 * after execution `since`: what ran before it had reached the join by then.
 */
function originsOf(
  run: WorkflowRun,
  since: number,
  from: readonly string[],
): readonly string[] {
  const later = run.executions.slice(since + 1);
  const found = new Set(from);
  // A set is walked in insertion order, additions included.
  for (const node of found) {
    for (const e of later) {
      if (e.node !== node) continue;
      for (const f of behind(run, node, e.arrivedFrom)) found.add(f);
    }
  }
  return [...found].filter((node) => later.some((e) => e.node === node));
}

/**
 * A node that ended is cut off when its work is on its way to `join` only
 * through nodes that `graph` no longer leads there from, though `graph` still
 * leads the node itself there. One that a mark covers had turned away, and one
 * that is active does its work again.
 */
function cutFrom(
  run: WorkflowRun,
  graph: Graph,
  join: string,
): readonly GraphProblem[] {
  const since = run.executions.findLastIndex((e) => e.node === join);
  const kept = new Set<string>();
  /** The first node found that holds the work and no longer leads there. */
  const cut = new Map<string, string>();
  for (const { node, from } of carriers(run, join)) {
    const origins = originsOf(run, since, from);
    if (leadsTo(graph, node, join)) {
      for (const origin of origins) kept.add(origin);
    } else if (leadsTo(run.graph, node, join)) {
      for (const origin of origins) {
        if (!cut.has(origin)) cut.set(origin, node);
      }
    }
  }
  const exempt = new Set([
    ...kept,
    ...activeExecutions(run).map((e) => e.node),
    ...run.marks.filter((m) => m.at === join).map((m) => m.from),
  ]);
  return [...cut]
    .filter(([node]) => !exempt.has(node) && leadsTo(graph, node, join))
    .map(([node, through]) => ({
      at: atNode(node),
      problem: `Its work is on its way to the \`join: all\` \`${join}\` through \`${through}\`, which by the new graph no longer leads there, so \`${join}\` would start without it; keep a way from \`${through}\` to \`${join}\`, or make the join \`some\`.`,
    }));
}

/**
 * Only a join that was `all` before: its owner saw what had turned away when it
 * drew a new one.
 */
export function cutProblems(
  run: WorkflowRun,
  graph: Graph,
): readonly GraphProblem[] {
  return graph.nodes
    .filter(({ id }) => joinsAll(graph, id) && joinsAll(run.graph, id))
    .flatMap(({ id }) => cutFrom(run, graph, id));
}
