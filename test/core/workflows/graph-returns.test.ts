// biome-ignore-all lint/suspicious/noDuplicateTestHooks: `before` here lists what returned before a node.
import { describe, expect, it } from "vitest";
import type {
  Graph,
  GraphNode,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { alwaysReturnedBefore } from "../../../src/features/workflows/domain/model/graph-returns.ts";
import {
  type Extra,
  edge,
  forkJoin,
  graph,
  line,
  loop,
  nestedLoops,
  oneLoop,
  sorted,
} from "./support/paths.ts";

describe("alwaysReturnedBefore", () => {
  function before(g: Graph, node: string): string[] {
    return sorted(alwaysReturnedBefore(g, node));
  }

  /** s, then f forks to a and b, which meet at j; k follows. */
  function fork(join: "all" | "some", toA: Extra = {}, toB: Extra = {}): Graph {
    const g = graph("s f a b j k", [
      edge("s", "f"),
      edge("f", "a", toA),
      edge("f", "b", toB),
      edge("a", "j"),
      edge("b", "j"),
      edge("j", "k"),
    ]);
    return joining(g, join);
  }

  function joining(g: Graph, join: "all" | "some", id = "j"): Graph {
    const nodes = g.nodes.map((n) =>
      n.id === id ? ({ ...n, join } as GraphNode) : n,
    );
    return { ...g, nodes };
  }

  const when = { op: "empty", ref: { parameter: "p" } } as const;

  it("is empty for the start, even on a loop", () => {
    expect(before(nestedLoops, "a")).toEqual([]);
  });

  it("is empty for an unreachable node", () => {
    const g = graph("a b lost", [edge("a", "b")]);
    expect(before(g, "lost")).toEqual([]);
  });

  it("is every earlier node of a line", () => {
    expect(before(line, "c")).toEqual(["a", "b"]);
  });

  it("leaves out the branches of a fork after their join", () => {
    expect(before(forkJoin, "e")).toEqual(["a", "d", "s"]);
    expect(before(forkJoin, "d")).toEqual(["a", "s"]);
  });

  it("is not changed by a loop back", () => {
    expect(before(oneLoop, "d")).toEqual(["a", "b", "c"]);
  });

  it("counts a path that goes by a loop edge", () => {
    const g = graph("a b c", [edge("a", "b"), edge("b", "c"), loop("a", "c")]);
    expect(before(g, "c")).toEqual(["a"]);
  });

  it("leaves out a node whose error edge also leads there", () => {
    const g = graph("s x t", [
      edge("s", "x"),
      edge("x", "t"),
      edge("x", "t", { on: "error" }),
    ]);
    expect(before(g, "t")).toEqual(["s"]);
  });

  it("takes a node whose error edge leads elsewhere", () => {
    const g = graph("s x t e", [
      edge("s", "x"),
      edge("x", "t"),
      edge("x", "e", { on: "error" }),
    ]);
    expect(before(g, "t")).toEqual(["s", "x"]);
  });

  it("takes both branches of a fork at their join all and after", () => {
    expect(before(fork("all"), "j")).toEqual(["a", "b", "f", "s"]);
    expect(before(fork("all"), "k")).toEqual(["a", "b", "f", "j", "s"]);
  });

  it("takes neither branch of a fork at a join some", () => {
    expect(before(fork("some"), "j")).toEqual(["f", "s"]);
    expect(before(fork("some"), "k")).toEqual(["f", "j", "s"]);
  });

  it.each<[string, Extra, Extra]>([
    ["two outcomes", {}, { on: "fail" }],
    ["when and else", { when }, { else: true }],
    ["when", { when }, { when }],
  ])("takes neither branch of a fork with %s", (_name, toA, toB) => {
    expect(before(fork("all", toA, toB), "j")).toEqual(["f", "s"]);
  });

  it("leaves out a node on only one of two paths inside a branch", () => {
    const g = graph("s f a b c d j", [
      edge("s", "f"),
      edge("f", "a"),
      edge("f", "b"),
      edge("a", "c"),
      edge("a", "d", { on: "fail" }),
      edge("c", "j"),
      edge("d", "j"),
      edge("b", "j"),
    ]);
    expect(before(joining(g, "all"), "j")).toEqual(["a", "b", "f", "s"]);
  });

  it("leaves out a branch node that reaches the join by its error", () => {
    const g = fork("all");
    const edges = [...g.edges, edge("a", "j", { on: "error" })];
    expect(before({ ...g, edges }, "j")).toEqual(["b", "f", "s"]);
  });

  it.each<[string, string, Graph["edges"]]>([
    ["directly", "s a b t", [edge("a", "b")]],
    ["through a node", "s a b c t", [edge("a", "c"), edge("c", "b")]],
  ])(
    "leaves out a branch node that another branch leads to %s",
    (_name, ids, fromA) => {
      const g = graph(ids, [
        edge("s", "a"),
        edge("s", "b"),
        ...fromA,
        edge("a", "t", { on: "fail" }),
        edge("b", "t"),
      ]);
      expect(before(joining(g, "all", "t"), "t")).toEqual(["a", "s"]);
    },
  );
});
