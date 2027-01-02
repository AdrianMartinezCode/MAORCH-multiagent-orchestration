// The check runs in the server's only thread, so the worst graphs within the
// caps must be quick to check.

import { describe, expect, it } from "vitest";
import type {
  Graph,
  GraphEdge,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";
import { agent, edge, end } from "./support/check.ts";
import { known } from "./support/graphs.ts";

/** 39 agent nodes, `n0` first, and one end. */
const COUNT = 39;
const id = (i: number) => (i < COUNT ? `n${i}` : "done");
const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => from + i);

/**
 * Every node is a `join: all` that reads the node before it and goes on with its
 * conversation, which asks every question the check has about paths.
 */
function graphOf(edges: readonly GraphEdge[]): Graph {
  const nodes = range(0, COUNT).map((i) =>
    agent(id(i), {
      join: "all",
      outcomes: [...new Set(edges.filter((e) => e.from === id(i)).map(on))],
      outputs: [{ name: "v", type: "text" }],
      ...(i === 0
        ? {}
        : {
            inputs: [{ node: id(i - 1), output: "v" }],
            context: { sameAs: id(i - 1) },
          }),
    }),
  );
  return {
    start: "n0",
    nodes: [...nodes, end("done")],
    edges: edges.slice(0, 200),
  };
}
const on = (e: GraphEdge) => e.on;

/** Each node forks to the next five. */
const dense = range(0, COUNT).flatMap((i) =>
  range(i + 1, Math.min(i + 6, COUNT + 1)).map((j) => edge(id(i), id(j))),
);

/** `n0` forks to `heads` nodes, which all fork to the same others. */
function wide(heads: number): GraphEdge[] {
  const first = range(1, heads + 1);
  const rest = range(heads + 1, COUNT);
  return [
    ...first.map((i) => edge("n0", id(i))),
    ...rest.map((j) => edge(id(j), "done")),
    ...first.flatMap((i) => rest.map((j) => edge(id(i), id(j)))),
  ];
}

/** A ladder of forks with loops back from every third node. */
const loops = range(0, COUNT).flatMap((i) => [
  edge(id(i), id(i + 1)),
  ...(i + 2 <= COUNT ? [edge(id(i), id(i + 2))] : []),
  ...(i + 3 <= COUNT ? [edge(id(i), id(i + 3))] : []),
  ...(i % 3 === 2
    ? [
        edge(id(i), id(i - 2), "again", { maxTimes: 1 }),
        edge(id(i), "done", "exhausted"),
      ]
    : []),
]);

/** Ten outcomes that each fork to two nodes further on. */
const manyOutcomes = range(0, COUNT).flatMap((i) =>
  range(0, i < 20 ? 10 : 1).flatMap((o) =>
    [1, 2].map((k) => edge(id(i), id(Math.min(i + o + k, COUNT)), `o${o}`)),
  ),
);

/** Five forks into a ring of 33, so that many pairs of branches share much. */
const ring = [
  ...range(6, COUNT).map((i) => edge(id(i), id(i + 1 < COUNT ? i + 1 : 6))),
  ...range(0, 5).flatMap((f) => range(6, COUNT).map((i) => edge(id(f), id(i)))),
];

/** Fourteen nodes that all lead to one another. */
const knot = [
  ...range(1, 15).map((i) => edge("n0", id(i))),
  ...range(1, 15).flatMap((i) =>
    range(1, 15)
      .filter((j) => j !== i)
      .map((j) => edge(id(i), id(j))),
  ),
];

describe("the cost of checkGraph", () => {
  it.each([
    ["five forks into a ring", ring],
    ["a knot of forward edges", knot],
    ["a dense graph", dense],
    ["a wide fork of 5", wide(5)],
    ["a wide fork of 19", wide(19)],
    ["crossing loops", loops],
    ["many outcomes", manyOutcomes],
  ])("is quick for %s", (_name, edges) => {
    const graph = graphOf(edges);
    // The best of three: one run may wait for a busy machine, and the work itself
    // takes about 40 ms. The aim is 200 ms.
    const times = [1, 2, 3].map(() => {
      const start = performance.now();
      checkGraph(graph, known);
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(1000);
  });
});
