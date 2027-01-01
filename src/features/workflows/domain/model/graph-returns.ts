// "When a node has always returned before another" (semantics.md), which the
// check of a graph asks of every value and conversation taken from a node.

import type { Graph, GraphEdge } from "./graph.ts";
import { forwardEdges, targetsBy, walk } from "./graph-paths.ts";

/** `edges` without those that `node` returns by: all its own but `error`. */
function withoutReturns(
  edges: readonly GraphEdge[],
  node: string,
): readonly GraphEdge[] {
  return edges.filter((e) => e.from !== node || e.on === "error");
}

/**
 * The nodes that have returned before `node` by the first two rules of
 * semantics.md: it is reached only through their returns, or it is a
 * `join: all` of a fork that has them on a whole branch.
 */
function returnedBeforeByItself(graph: Graph, node: string): string[] {
  const all = targetsBy(graph, graph.edges);
  const reached = walk(all, [graph.start]);
  if (node === graph.start || !reached.has(node)) return [];
  const others = [...reached].filter((other) => other !== node);
  const found = others.filter(
    (x) =>
      !walk(targetsBy(graph, withoutReturns(graph.edges, x)), [
        graph.start,
      ]).has(node),
  );
  const target = graph.nodes.find((n) => n.id === node);
  if (target?.kind === "end" || target?.join !== "all") return found;

  const forward = forwardEdges(graph);
  const onward = targetsBy(graph, forward);
  const onwardWithout = new Map(
    others.map((x) => [x, targetsBy(graph, withoutReturns(forward, x))]),
  );
  for (const fork of others) {
    if (walk(all, [graph.start], new Set([fork])).has(node)) continue;
    const edges = graph.edges.filter((e) => e.from === fork && all.has(e.to));
    if (new Set(edges.map((e) => e.on)).size !== 1) continue;
    if (edges.some((e) => e.when || e.else)) continue;
    const heads = new Set(
      edges.filter((e) => e.maxTimes === undefined).map((e) => e.to),
    );
    if (heads.size < 2) continue;
    for (const head of heads) {
      if (!walk(onward, [head]).has(node)) continue;
      // What another branch leads to may run, or be turned away, without this one.
      const elsewhere = walk(
        onward,
        [...heads].filter((other) => other !== head),
      );
      for (const [x, targets] of onwardWithout) {
        if (elsewhere.has(x)) continue;
        if (!walk(targets, [head]).has(node)) found.push(x);
      }
    }
  }
  return found;
}

/**
 * For one graph, the nodes that have always returned before a node, as
 * `alwaysReturnedBefore`; it remembers what it worked out.
 */
export function returnsOf(graph: Graph): (node: string) => ReadonlySet<string> {
  const known = new Map<string, readonly string[]>();
  const byItself = (id: string) => {
    const before = known.get(id) ?? returnedBeforeByItself(graph, id);
    known.set(id, before);
    return before;
  };
  return (node) => {
    // The third rule: what returned before one of these returned before it.
    const found = new Set(byItself(node));
    for (const other of found) {
      for (const earlier of byItself(other)) found.add(earlier);
    }
    found.delete(node);
    return found;
  };
}

/** The nodes that have always returned before `node` starts. */
export function alwaysReturnedBefore(
  graph: Graph,
  node: string,
): ReadonlySet<string> {
  return returnsOf(graph)(node);
}
