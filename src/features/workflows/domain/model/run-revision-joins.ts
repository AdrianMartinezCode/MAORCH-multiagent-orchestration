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

/**
 * Every node that runs, has an arrival, or ran since `join` last started, that
 * led there and by `graph` no longer does. Which of them still carries whose
 * work is not asked.
 */
function cutFrom(
  run: WorkflowRun,
  graph: Graph,
  join: string,
): readonly GraphProblem[] {
  const since = run.executions.findLastIndex((e) => e.node === join);
  const working = new Set([
    ...run.executions.slice(since + 1).map((e) => e.node),
    ...activeExecutions(run).map((e) => e.node),
    ...run.arrivals.map((a) => a.to),
  ]);
  const cut = [...working].filter(
    (node) => leadsTo(run.graph, node, join) && !leadsTo(graph, node, join),
  );
  if (cut.length === 0) return [];
  const named = cut.map((node) => `\`${node}\``).join(", ");
  return [
    {
      at: atNode(join),
      problem: `The new graph no longer leads ${named} to this \`join: all\`, so \`${join}\` would start without that work; keep a way from each to \`${join}\`, or make the join \`some\`.`,
    },
  ];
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
