// The check of a graph before it is stored or started: every problem at once
// (docs/plan/workflow-graphs/semantics.md, "Checks"). Its parts are the
// `graph-check-*` files, by subject.

import { GRAPH_CAPS, type Graph } from "./graph.ts";
import { contextProblems } from "./graph-check-context.ts";
import { dataProblems } from "./graph-check-data.ts";
import { edgeRuleProblems } from "./graph-check-edges.ts";
import { limitProblems } from "./graph-check-limits.ts";
import { nestedProblems } from "./graph-check-nested.ts";
import { meetingProblems, pathProblems } from "./graph-check-paths.ts";
import type { GraphProblem, KnownParts } from "./graph-check-problem.ts";
import { structureProblems } from "./graph-check-structure.ts";
import { mayNotHaveReturned } from "./graph-check-values.ts";

export type {
  GraphProblem,
  KnownParts,
  KnownShape,
} from "./graph-check-problem.ts";

export function checkGraph(
  graph: Graph,
  known: KnownParts,
): readonly GraphProblem[] {
  // What has returned and what runs side by side cost too much to work out for a
  // graph over the cap, which has to shrink anyway.
  const small = graph.nodes.length <= GRAPH_CAPS.nodes;
  const notReturned = small ? mayNotHaveReturned(graph) : () => false;
  return [
    ...structureProblems(graph),
    ...limitProblems(graph),
    ...pathProblems(graph),
    ...edgeRuleProblems(graph),
    ...dataProblems(graph, known, notReturned),
    ...nestedProblems(graph, known, notReturned),
    ...(small ? meetingProblems(graph) : []),
    ...(small ? contextProblems(graph, notReturned) : []),
  ];
}
