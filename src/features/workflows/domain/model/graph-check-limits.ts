// The caps of check 9: every limit a graph sets is within them.

import { GRAPH_CAPS, type Graph, type GraphNode } from "./graph.ts";
import { atEdge, atNode, type GraphProblem } from "./graph-check-problem.ts";

/** Why a limit that counts is wrong, if it is set. */
function count(
  name: string,
  value: number | undefined,
  least: number,
  most = Number.MAX_SAFE_INTEGER,
): readonly string[] {
  if (value === undefined) return [];
  if (Number.isInteger(value) && value >= least && value <= most) return [];
  const range =
    most === Number.MAX_SAFE_INTEGER
      ? `of ${least} or more`
      : `from ${least} to ${most}`;
  return [`\`${name}\` must be a whole number ${range}.`];
}

/** Why a limit of money or time is wrong, if it is set. */
function positive(name: string, value: number | undefined): readonly string[] {
  return value === undefined || value > 0
    ? []
    : [`\`${name}\` must be more than 0.`];
}

function nodeLimits(node: GraphNode): readonly string[] {
  if (node.kind === "end") return [];
  const ofAll = [
    ...(node.outcomes.length > GRAPH_CAPS.outcomes
      ? [
          `A node has at most ${GRAPH_CAPS.outcomes} outcomes; this has ${node.outcomes.length}.`,
        ]
      : []),
    ...count("max_runs", node.maxRuns, 1, GRAPH_CAPS.maxRuns),
  ];
  if (node.kind === "human") return ofAll;
  const most = GRAPH_CAPS.forEachItems;
  return [
    ...ofAll,
    ...count("for_each.max", node.forEach?.max, 1, most),
    ...count("for_each.at_once", node.forEach?.atOnce, 1, most),
    ...count("retry", node.retry, 0, GRAPH_CAPS.retries),
    ...positive("budget_usd", node.budgetUsd),
    ...positive("timeout", node.timeout),
  ];
}

export function limitProblems(graph: Graph): readonly GraphProblem[] {
  const { limits, nodes } = graph;
  const ofGraph = [
    ...(nodes.length > GRAPH_CAPS.nodes
      ? [
          `A graph has at most ${GRAPH_CAPS.nodes} nodes; this has ${nodes.length}.`,
        ]
      : []),
    ...(graph.edges.length > GRAPH_CAPS.edges
      ? [
          `A graph has at most ${GRAPH_CAPS.edges} edges; this has ${graph.edges.length}.`,
        ]
      : []),
    ...count("max_executions", limits?.maxExecutions, 1, GRAPH_CAPS.executions),
    ...positive("budget_usd", limits?.budgetUsd),
    ...positive("hours", limits?.hours),
  ];
  return [
    ...ofGraph.map((problem) => ({ at: "graph", problem })),
    ...nodes.flatMap((node) =>
      nodeLimits(node).map((problem) => ({ at: atNode(node.id), problem })),
    ),
    ...graph.edges.flatMap((edge) =>
      count("max_times", edge.maxTimes, 1, GRAPH_CAPS.maxTimes).map(
        (problem) => ({ at: atEdge(edge), problem }),
      ),
    ),
  ];
}
