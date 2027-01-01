// The short graph notation of the `graph-paths` and `graph-returns` tests.

import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../../src/features/workflows/domain/model/graph.ts";

export type Extra = Partial<Omit<GraphEdge, "from" | "to">>;

export function edge(from: string, to: string, extra: Extra = {}): GraphEdge {
  return { from, to, on: "pass", ...extra };
}

export function loop(from: string, to: string, on = "again"): GraphEdge {
  return edge(from, to, { on, maxTimes: 2 });
}

/** Starts at the first of `ids`; `ends` are the ids that are end nodes. */
export function graph(
  ids: string,
  edges: readonly GraphEdge[],
  ends: readonly string[] = [],
): Graph {
  const nodes = ids.split(" ").map(
    (id): GraphNode =>
      ends.includes(id)
        ? { id, kind: "end", name: id, result: "success" }
        : {
            id,
            kind: "agent",
            agent: OWNER,
            instructions: "",
            outcomes: ["pass", "fail"],
          },
  );
  return { start: nodes[0]?.id ?? "", nodes, edges };
}

export function sorted(set: ReadonlySet<string>): string[] {
  return [...set].sort();
}

export const line = graph("a b c", [edge("a", "b"), edge("b", "c")]);

export const forkJoin = graph("s a b c d e", [
  edge("s", "a"),
  edge("a", "b"),
  edge("a", "c"),
  edge("b", "d"),
  edge("c", "d"),
  edge("d", "e"),
]);

export const oneLoop = graph("a b c d", [
  edge("a", "b"),
  edge("b", "c"),
  edge("c", "d"),
  loop("c", "b"),
]);

export const nestedLoops = graph("a b c d e", [
  edge("a", "b"),
  edge("b", "c"),
  edge("c", "d"),
  edge("d", "e"),
  loop("c", "b"),
  loop("d", "a"),
]);
