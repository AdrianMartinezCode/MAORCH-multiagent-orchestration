// The paths of a graph, for its check and its run. An edge to `$owner`, or to a
// node that does not exist, leads nowhere.

import type { Graph, GraphEdge } from "./graph.ts";

/** Each node's targets; every node has an entry. */
export type Targets = ReadonlyMap<string, readonly string[]>;

/** The edges without `maxTimes`. */
export function forwardEdges(graph: Graph): readonly GraphEdge[] {
  return graph.edges.filter((e) => e.maxTimes === undefined);
}

/** The edges with `maxTimes`. */
export function loopEdges(graph: Graph): readonly GraphEdge[] {
  return graph.edges.filter((e) => e.maxTimes !== undefined);
}

/** Where `edges` lead, from each node of the graph. */
export function targetsBy(graph: Graph, edges: readonly GraphEdge[]): Targets {
  const targets = new Map(graph.nodes.map((n) => [n.id, [] as string[]]));
  for (const e of edges) {
    if (targets.has(e.to)) targets.get(e.from)?.push(e.to);
  }
  return targets;
}

/** The nodes of `from` and all they lead to, never entering one of `without`. */
export function walk(
  targets: Targets,
  from: readonly string[],
  without: ReadonlySet<string> = new Set(),
): Set<string> {
  const seen = new Set<string>();
  const queue = [...from];
  for (const id of queue) {
    const next = targets.get(id);
    if (!next || seen.has(id) || without.has(id)) continue;
    seen.add(id);
    queue.push(...next);
  }
  return seen;
}

/** The nodes `from` leads to by forward edges; itself only when on a cycle. */
export function forwardReach(graph: Graph, from: string): ReadonlySet<string> {
  const targets = targetsBy(graph, forwardEdges(graph));
  return walk(targets, targets.get(from) ?? []);
}

/** The nodes `from` leads to by any edge; itself only when on a cycle. */
export function reach(graph: Graph, from: string): ReadonlySet<string> {
  const targets = targetsBy(graph, graph.edges);
  return walk(targets, targets.get(from) ?? []);
}

/** The nodes of one cycle of forward edges, in its order, if there is one. */
export function forwardCycle(graph: Graph): readonly string[] | undefined {
  const targets = targetsBy(graph, forwardEdges(graph));
  const done = new Set<string>();
  const path: string[] = [];
  const visit = (id: string): string[] | undefined => {
    const at = path.indexOf(id);
    if (at >= 0) return path.slice(at);
    if (done.has(id)) return undefined;
    path.push(id);
    for (const next of targets.get(id) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    done.add(id);
    return undefined;
  };
  for (const id of targets.keys()) {
    const cycle = visit(id);
    if (cycle) return cycle;
  }
  return undefined;
}

/** The nodes from which some path leads to an end, the ends included. */
export function nodesThatReachAnEnd(graph: Graph): ReadonlySet<string> {
  const back = graph.edges.map((e) => ({ ...e, from: e.to, to: e.from }));
  const ends = graph.nodes.filter((n) => n.kind === "end").map((n) => n.id);
  return walk(targetsBy(graph, back), ends);
}

/** The nodes that every path from the start to `node` passes before it. */
function passedBefore(graph: Graph, node: string): ReadonlySet<string> {
  const targets = targetsBy(graph, graph.edges);
  const reached = walk(targets, [graph.start]);
  if (node === graph.start || !reached.has(node)) return new Set();
  // A node is on every path when, without it, no path is left.
  return new Set(
    [...reached].filter(
      (other) =>
        other !== node &&
        !walk(targets, [graph.start], new Set([other])).has(node),
    ),
  );
}

/**
 * Whether two edges of one node can be taken together. Edges of one outcome are,
 * but for an `else` beside a `when`. When a loop edge is not taken, its
 * `exhausted` or `unchanged` edge is taken with the rest of that outcome.
 */
function takenTogether(
  a: GraphEdge,
  b: GraphEdge,
  loops: readonly GraphEdge[],
): boolean {
  const overflow = (x: GraphEdge, y: GraphEdge) =>
    (x.on === "exhausted" || x.on === "unchanged") &&
    loops.some((loop) => loop !== y && loop.on === y.on);
  if (overflow(a, b) || overflow(b, a)) return true;
  return a.on === b.on && !(a.else && b.when) && !(b.else && a.when);
}

/**
 * Two branches that start together. A branch is followed over all edges, but not
 * back to the node that forked or to one that every path to it passes: arriving
 * there starts a new round.
 */
type BranchPair = {
  readonly heads: readonly [string, string];
  /** What each head leads to, itself included. */
  readonly reached: readonly [ReadonlySet<string>, ReadonlySet<string>];
  /**
   * Whether one node lies on every way from the first head to `first` and from
   * the second head to `second`.
   */
  readonly share: (first: string, second: string, node: string) => boolean;
};

function branchPairs(graph: Graph): readonly BranchPair[] {
  const targets = targetsBy(graph, graph.edges);
  const pairs: BranchPair[] = [];
  for (const { id } of graph.nodes) {
    const edges = graph.edges.filter((e) => e.from === id);
    const loops = edges.filter((e) => e.maxTimes !== undefined);
    const earlier = new Set([id, ...passedBefore(graph, id)]);
    const branch = (head: string, without?: string) =>
      walk(
        targets,
        [head],
        without === undefined ? earlier : new Set([...earlier, without]),
      );
    for (const [i, a] of edges.entries()) {
      for (const b of edges.slice(i + 1)) {
        if (a.to === b.to || !takenTogether(a, b, loops)) continue;
        pairs.push({
          heads: [a.to, b.to],
          reached: [branch(a.to), branch(b.to)],
          share: (first, second, node) =>
            !branch(a.to, node).has(first) && !branch(b.to, node).has(second),
        });
      }
    }
  }
  return pairs;
}

/** The nodes where two side-by-side branches first meet. */
export function sideBySideMeetings(graph: Graph): ReadonlySet<string> {
  const meetings = new Set<string>();
  for (const { reached, share } of branchPairs(graph)) {
    const common = [...reached[0]].filter((node) => reached[1].has(node));
    for (const node of common) {
      const later = common.some(
        (other) => other !== node && share(node, node, other),
      );
      if (!later) meetings.add(node);
    }
  }
  return meetings;
}

/**
 * For one graph, whether two nodes may run side by side: neither leads to the
 * other by forward edges, and two branches that start together lead to one each
 * without a node that both must pass.
 */
export function sideBySideOf(graph: Graph): (x: string, y: string) => boolean {
  const pairs = branchPairs(graph);
  return (x, y) => {
    if (x === y) return false;
    if (forwardReach(graph, x).has(y) || forwardReach(graph, y).has(x)) {
      return false;
    }
    return pairs.some(({ reached: [a, b], share }) => {
      const both = [...a].filter((node) => b.has(node));
      const apart = (first: string, second: string) =>
        a.has(first) &&
        b.has(second) &&
        !both.some((node) => share(first, second, node));
      return apart(x, y) || apart(y, x);
    });
  };
}
