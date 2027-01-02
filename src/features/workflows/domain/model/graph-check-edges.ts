// Check 4: every outcome has an edge that is certain to be taken. With it, what
// `when`, `else`, `exhausted` and `unchanged` ask of the edges of a node, and
// where a loop edge may lead.

import { conditionProblems } from "./condition.ts";
import { type Graph, type GraphEdge, GraphNode, OWNER } from "./graph.ts";
import { atEdge, atNode, type GraphProblem } from "./graph-check-problem.ts";
import { forwardReach, loopEdges, targetsBy, walk } from "./graph-paths.ts";

/** Taken instead of a loop edge, so never loop edges themselves. */
const INSTEAD_OF_LOOP = ["exhausted", "unchanged"];

type Working = Exclude<GraphNode, { kind: "end" }>;

function outcomeProblems(
  node: Working,
  edges: readonly GraphEdge[],
): readonly string[] {
  const problems: string[] = [];
  if (node.outcomes.length === 0) {
    problems.push("The node has no outcome; list at least one in `outcomes`.");
  }
  const taken = new Set([...node.outcomes, ...edges.map((e) => e.on)]);
  for (const on of taken) {
    const drawn = edges.filter((e) => e.on === on);
    if (drawn.length === 0) {
      problems.push(
        `The outcome \`${on}\` has no edge; draw one from this node, to a node or \`$owner\`.`,
      );
    } else if (drawn.every((e) => e.when && !e.else)) {
      problems.push(
        `Every edge of \`${on}\` has a \`when\`; add one with \`else: true\` for when none holds.`,
      );
    }
  }
  const loops = edges.some(
    (e) => e.maxTimes !== undefined && !INSTEAD_OF_LOOP.includes(e.on),
  );
  if (loops && !edges.some((e) => e.on === "exhausted")) {
    problems.push(
      "A loop edge leaves this node; add an `exhausted` edge for when it has no turns left.",
    );
  }
  return problems;
}

function insteadOfLoopProblem(
  graph: Graph,
  node: GraphNode,
  edge: GraphEdge,
): string | undefined {
  if (edge.maxTimes !== undefined) {
    return `An \`${edge.on}\` edge cannot be a loop edge; remove its \`max_times\`.`;
  }
  const looping = graph.edges.some(
    (e) =>
      e.from === node.id &&
      e.maxTimes !== undefined &&
      !INSTEAD_OF_LOOP.includes(e.on),
  );
  if (!looping) {
    return `No loop edge leaves \`${node.id}\`, so \`${edge.on}\` is never taken; remove this edge.`;
  }
  if (edge.on !== "unchanged") return undefined;
  const list = GraphNode.outputsOf(node).some(
    (o) => o.name === edge.output && o.type === "list",
  );
  return list
    ? undefined
    : `An \`unchanged\` edge compares a \`list\` output of \`${node.id}\`; name one in \`output\`.`;
}

/**
 * A loop edge leads back. One into a `join: all` also leaves the join itself, or
 * a node that no way from the start reaches without it.
 */
function loopProblem(
  graph: Graph,
  { from, to }: GraphEdge,
  target: GraphNode | undefined,
): string | undefined {
  // Check 1 says that the target is missing.
  if (!target && to !== OWNER) return undefined;
  if (to !== from && !forwardReach(graph, to).has(from)) {
    return "This loop edge does not lead back; point it at its own node or one that leads there, or remove its `max_times`.";
  }
  if (target?.kind === "end" || target?.join !== "all") return undefined;
  const all = targetsBy(graph, graph.edges);
  return walk(all, [graph.start], new Set([to])).has(from)
    ? `This loop edge enters a \`join: all\` that not every way from the start to \`${from}\` passes; loop to another node, or make it \`join: some\`.`
    : undefined;
}

export function edgeRuleProblems(graph: Graph): readonly GraphProblem[] {
  const problems: GraphProblem[] = [];
  const looped = new Set(loopEdges(graph).map((e) => e.to));
  for (const node of graph.nodes) {
    if (node.kind === "end") continue;
    if (node.maxRuns !== undefined && !looped.has(node.id)) {
      problems.push({
        at: atNode(node.id),
        problem:
          "`max_runs` limits how often a loop may lead into a node, and no loop edge enters this one; remove it.",
      });
    }
    const edges = graph.edges.filter((e) => e.from === node.id);
    for (const problem of outcomeProblems(node, edges)) {
      problems.push({ at: atNode(node.id), problem });
    }
  }
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const edge of graph.edges) {
    const report = (problem: string) =>
      problems.push({ at: atEdge(edge), problem });
    const from = nodes.get(edge.from);
    if (from && from.kind !== "end" && INSTEAD_OF_LOOP.includes(edge.on)) {
      const problem = insteadOfLoopProblem(graph, from, edge);
      if (problem) report(problem);
    } else if (from && edge.maxTimes !== undefined) {
      const problem = loopProblem(graph, edge, nodes.get(edge.to));
      if (problem) report(problem);
    }
    if (!edge.when) {
      const always = (e: GraphEdge) =>
        e.from === edge.from && e.on === edge.on && !e.when && !e.else;
      if (edge.else && graph.edges.some(always)) {
        report(
          `This \`else\` edge is never taken: another edge of \`${edge.on}\` has no \`when\`; give that edge a \`when\`, or remove this one.`,
        );
      }
      continue;
    }
    if (edge.else) {
      report("An edge has `when` or `else`, not both; remove one.");
    }
    for (const problem of conditionProblems(edge.when, graph)) {
      report(`In \`when\`, ${problem}; compare a declared value of its type.`);
    }
  }
  return problems;
}
