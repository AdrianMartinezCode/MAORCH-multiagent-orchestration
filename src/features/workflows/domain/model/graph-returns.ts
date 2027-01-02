// "When a node has always returned before another" (semantics.md), which the
// check of a graph asks of every value and conversation taken from a node.

import type { Graph, GraphEdge } from "./graph.ts";
import { forwardEdges, once, targetsBy, walk } from "./graph-paths.ts";

/** `edges` without those that `node` returns by: all its own but `error`. */
function withoutReturns(
  edges: readonly GraphEdge[],
  node: string,
): readonly GraphEdge[] {
  return edges.filter((e) => e.from !== node || e.on === "error");
}

/**
 * For one graph, the nodes that have returned before a node by the first two
 * rules of semantics.md: it is reached only through their returns, or it is a
 * `join: all` of a fork that has them on a whole branch.
 */
function returnedByThemselvesOf(
  graph: Graph,
): (node: string) => readonly string[] {
  const all = targetsBy(graph, graph.edges);
  const reached = walk(all, [graph.start]);
  const forward = forwardEdges(graph);
  const onward = targetsBy(graph, forward);
  // Each walk below is the same for every node that asks.
  const unreturned = once((x) =>
    walk(targetsBy(graph, withoutReturns(graph.edges, x)), [graph.start]),
  );
  const around = once((fork) => walk(all, [graph.start], new Set([fork])));
  const ahead = once((head) => walk(onward, [head]));
  const aheadUnreturned = once((x) => {
    const targets = targetsBy(graph, withoutReturns(forward, x));
    return once((head) => walk(targets, [head]));
  });
  /** The heads of a fork, with what the other branches lead to. */
  const branches = once((fork) => {
    const edges = graph.edges.filter((e) => e.from === fork && all.has(e.to));
    if (new Set(edges.map((e) => e.on)).size !== 1) return [];
    if (edges.some((e) => e.when || e.else)) return [];
    const heads = new Set(
      edges.filter((e) => e.maxTimes === undefined).map((e) => e.to),
    );
    if (heads.size < 2) return [];
    return [...heads].map((head) => ({
      head,
      // What another branch leads to may run, or be turned away, without this one.
      elsewhere: walk(
        onward,
        [...heads].filter((other) => other !== head),
      ),
    }));
  });

  return (node) => {
    if (node === graph.start || !reached.has(node)) return [];
    const others = [...reached].filter((other) => other !== node);
    const found = others.filter((x) => !unreturned(x).has(node));
    const target = graph.nodes.find((n) => n.id === node);
    if (target?.kind === "end" || target?.join !== "all") return found;

    for (const fork of others) {
      if (around(fork).has(node)) continue;
      for (const { head, elsewhere } of branches(fork)) {
        if (!ahead(head).has(node)) continue;
        for (const x of others) {
          if (elsewhere.has(x)) continue;
          if (!aheadUnreturned(x)(head).has(node)) found.push(x);
        }
      }
    }
    return found;
  };
}

/**
 * For one graph, the nodes that have always returned before a node, as
 * `alwaysReturnedBefore`; it remembers what it worked out.
 */
export function returnsOf(graph: Graph): (node: string) => ReadonlySet<string> {
  const byItself = once(returnedByThemselvesOf(graph));
  return once((node) => {
    // The third rule: what returned before one of these returned before it.
    const found = new Set(byItself(node));
    for (const other of found) {
      for (const earlier of byItself(other)) found.add(earlier);
    }
    found.delete(node);
    return found;
  });
}

/** The nodes that have always returned before `node` starts. */
export function alwaysReturnedBefore(
  graph: Graph,
  node: string,
): ReadonlySet<string> {
  return returnsOf(graph)(node);
}
