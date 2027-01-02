// Checks 2, 3, 10 and 11: what the paths of a graph must be like.

import type { Graph } from "./graph.ts";
import { atNode, type GraphProblem } from "./graph-check-problem.ts";
import {
  forwardEdges,
  forwardReach,
  nodesThatReachAnEnd,
  reach,
  sideBySideMeetings,
} from "./graph-paths.ts";

/** Check 2, once for each knot of forward edges. */
function cycleProblems(graph: Graph): readonly GraphProblem[] {
  const ahead = new Map(
    graph.nodes.map((n) => [n.id, forwardReach(graph, n.id)]),
  );
  const named = new Set<string>();
  const problems: GraphProblem[] = [];
  for (const [id, reached] of ahead) {
    if (named.has(id) || !reached.has(id)) continue;
    const knot = [...reached].filter((other) => ahead.get(other)?.has(id));
    for (const member of knot) named.add(member);
    problems.push({
      at: "graph",
      problem: `The forward edges form a cycle through ${knot.map((n) => `\`${n}\``).join(", ")}; give one of its edges \`max_times\`.`,
    });
  }
  return problems;
}

/** Check 3. Without a start or an end, that half of it is not judged. */
function reachProblems(graph: Graph): readonly GraphProblem[] {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const problems: GraphProblem[] = [];
  if (ids.has(graph.start)) {
    const reached = reach(graph, graph.start);
    for (const id of ids) {
      if (id === graph.start || reached.has(id)) continue;
      problems.push({
        at: atNode(id),
        problem: "No path leads here from the start; draw an edge to it.",
      });
    }
  }
  if (graph.nodes.some((n) => n.kind === "end")) {
    const ending = nodesThatReachAnEnd(graph);
    for (const id of ids) {
      if (ending.has(id)) continue;
      problems.push({
        at: atNode(id),
        problem: "No path leads from here to an `end`; draw one.",
      });
    }
  }
  return problems;
}

/**
 * Check 10. An `end` is always `join: some`. A loop edge starts its target
 * without a join, so only a node that forward edges enter from two nodes or more
 * needs one.
 */
function joinProblems(graph: Graph): readonly GraphProblem[] {
  const meetings = sideBySideMeetings(graph);
  const forward = forwardEdges(graph);
  const entries = (id: string) =>
    new Set(forward.filter((e) => e.to === id).map((e) => e.from)).size;
  return graph.nodes
    .filter(
      (n) =>
        n.kind !== "end" && !n.join && meetings.has(n.id) && entries(n.id) > 1,
    )
    .map((n) => ({
      at: atNode(n.id),
      problem:
        "Side-by-side branches meet here; say `join: all` or `join: some`.",
    }));
}

/**
 * Check 11: from a node that writes, no way leads to an `end` without passing a
 * node that checks. The node's own `error` edges are not ways: it failed.
 */
function writeProblems(graph: Graph): readonly GraphProblem[] {
  if (!graph.policies?.includes("check_writes")) return [];
  const tagged = (tag: "writes" | "checks") =>
    graph.nodes.filter((n) => n.kind !== "end" && n.tags?.includes(tag));
  const checks = new Set(tagged("checks").map((n) => n.id));
  const ends = graph.nodes.filter((n) => n.kind === "end").map((n) => n.id);
  return tagged("writes").flatMap((writer) => {
    const edges = graph.edges.filter(
      (e) => !checks.has(e.to) && !(e.from === writer.id && e.on === "error"),
    );
    const unchecked = reach({ ...graph, edges }, writer.id);
    return ends.some((end) => unchecked.has(end))
      ? [
          {
            at: atNode(writer.id),
            problem:
              "This node writes and a way from it reaches an `end` unchecked; put a node tagged `checks` on every way.",
          },
        ]
      : [];
  });
}

export function pathProblems(graph: Graph): readonly GraphProblem[] {
  return [
    ...cycleProblems(graph),
    ...reachProblems(graph),
    ...writeProblems(graph),
  ];
}

/** The path checks whose work grows fast with the size of a graph. */
export function meetingProblems(graph: Graph): readonly GraphProblem[] {
  return joinProblems(graph);
}
