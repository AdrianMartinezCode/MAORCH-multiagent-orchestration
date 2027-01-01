// Small valid graphs and the assertion of the `graph-check*` tests.

import { expect } from "vitest";
import type {
  AgentNode,
  EndNode,
  Graph,
  GraphEdge,
  GraphNode,
} from "../../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../../src/features/workflows/domain/model/graph-check.ts";
import { known } from "./graphs.ts";

export function agent(id: string, extra: Partial<AgentNode> = {}): AgentNode {
  return {
    id,
    kind: "agent",
    agent: "builder",
    instructions: "",
    outcomes: ["done"],
    ...extra,
  };
}

export function end(id: string, name = id): EndNode {
  return { id, kind: "end", name, result: "success" };
}

export function edge(
  from: string,
  to: string,
  on = "done",
  extra: Partial<GraphEdge> = {},
): GraphEdge {
  return { from, to, on, ...extra };
}

/** a -> b -> done */
export const line: Graph = {
  start: "a",
  nodes: [agent("a"), agent("b"), end("done")],
  edges: [edge("a", "b"), edge("b", "done")],
};

/** `line` with a loop from b back to a, and b's outputs `found` and `note`. */
export const looped: Graph = {
  start: "a",
  nodes: [
    agent("a"),
    agent("b", {
      outcomes: ["done", "again"],
      outputs: [
        { name: "found", type: "list" },
        { name: "note", type: "text" },
      ],
    }),
    end("done"),
  ],
  edges: [
    edge("a", "b"),
    edge("b", "done"),
    edge("b", "a", "again", { maxTimes: 2 }),
    edge("b", "done", "exhausted"),
  ],
};

/** s forks to x and y, which meet at j (`join: all`). */
export const forked: Graph = {
  start: "s",
  nodes: [
    agent("s"),
    agent("x"),
    agent("y"),
    agent("j", { join: "all" }),
    end("done"),
  ],
  edges: [
    edge("s", "x"),
    edge("s", "y"),
    edge("x", "j"),
    edge("y", "j"),
    edge("j", "done"),
  ],
};

/** `graph` with fields of the node `id` replaced. */
export function changed(
  graph: Graph,
  id: string,
  fields: Record<string, unknown>,
): Graph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === id ? ({ ...n, ...fields } as GraphNode) : n,
    ),
  };
}

/** `graph` with more nodes and edges. */
export function added(
  graph: Graph,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[] = [],
): Graph {
  return {
    ...graph,
    nodes: [...graph.nodes, ...nodes],
    edges: [...graph.edges, ...edges],
  };
}

export function expectValid(graph: Graph, parts = known): void {
  expect(checkGraph(graph, parts)).toEqual([]);
}

export function expectOne(
  graph: Graph,
  at: string,
  problem?: RegExp,
  parts = known,
): void {
  const found = checkGraph(graph, parts);
  expect(found.map((p) => p.at)).toEqual([at]);
  if (problem) expect(found[0]?.problem).toMatch(problem);
}
