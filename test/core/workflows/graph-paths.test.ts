import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  alwaysRanBefore,
  forwardCycle,
  forwardEdges,
  forwardReach,
  loopEdges,
  nodesThatReachAnEnd,
  reach,
  sideBySideMeetings,
} from "../../../src/features/workflows/domain/model/graph-paths.ts";

type Extra = Partial<Omit<GraphEdge, "from" | "to">>;

function edge(from: string, to: string, extra: Extra = {}): GraphEdge {
  return { from, to, on: "pass", ...extra };
}

function loop(from: string, to: string, on = "again"): GraphEdge {
  return edge(from, to, { on, maxTimes: 2 });
}

/** Starts at the first of `ids`; `ends` are the ids that are end nodes. */
function graph(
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

function sorted(set: ReadonlySet<string>): string[] {
  return [...set].sort();
}

/** A cycle turned so that its smallest id comes first. */
function turned(cycle: readonly string[] | undefined): string[] | undefined {
  if (!cycle) return undefined;
  const first = cycle.indexOf([...cycle].sort()[0] ?? "");
  return [...cycle.slice(first), ...cycle.slice(0, first)];
}

const line = graph("a b c", [edge("a", "b"), edge("b", "c")]);

const forkJoin = graph("s a b c d e", [
  edge("s", "a"),
  edge("a", "b"),
  edge("a", "c"),
  edge("b", "d"),
  edge("c", "d"),
  edge("d", "e"),
]);

const oneLoop = graph("a b c d", [
  edge("a", "b"),
  edge("b", "c"),
  edge("c", "d"),
  loop("c", "b"),
]);

const nestedLoops = graph("a b c d e", [
  edge("a", "b"),
  edge("b", "c"),
  edge("c", "d"),
  edge("d", "e"),
  loop("c", "b"),
  loop("d", "a"),
]);

const crossingLoops = graph("a b c d e", [
  edge("a", "b"),
  edge("b", "c"),
  edge("c", "d"),
  edge("d", "e"),
  loop("c", "a"),
  loop("d", "b"),
]);

describe("forwardEdges and loopEdges", () => {
  const edges = [
    edge("a", "b"),
    loop("b", "a"),
    edge("b", "c", { on: "exhausted" }),
    edge("b", "c", { on: "unchanged" }),
    edge("b", "c", { on: "error" }),
    edge("c", OWNER),
    edge("c", OWNER, { on: "fail", maxTimes: 1 }),
  ];
  const mixed = graph("a b c", edges);

  it("takes every edge without maxTimes as forward, whatever it is on", () => {
    expect(forwardEdges(mixed)).toEqual([
      edges[0],
      edges[2],
      edges[3],
      edges[4],
      edges[5],
    ]);
  });

  it("takes the edges with maxTimes as loop edges", () => {
    expect(loopEdges(mixed)).toEqual([edges[1], edges[6]]);
  });
});

describe("forwardReach", () => {
  it("reaches the later nodes of a line, not the start itself", () => {
    expect(sorted(forwardReach(line, "a"))).toEqual(["b", "c"]);
    expect(sorted(forwardReach(line, "c"))).toEqual([]);
  });

  it("reaches both branches of a fork and what follows the join", () => {
    expect(sorted(forwardReach(forkJoin, "a"))).toEqual(["b", "c", "d", "e"]);
  });

  it("does not follow loop edges", () => {
    expect(sorted(forwardReach(oneLoop, "c"))).toEqual(["d"]);
    expect(sorted(forwardReach(nestedLoops, "d"))).toEqual(["e"]);
  });

  it("includes the node itself when it is on a forward cycle", () => {
    const cyclic = graph("a b c", [
      edge("a", "b"),
      edge("b", "c"),
      edge("c", "b"),
    ]);
    expect(sorted(forwardReach(cyclic, "b"))).toEqual(["b", "c"]);
  });

  it("leads nowhere by an edge to the owner or to a missing node", () => {
    const dead = graph("a", [edge("a", OWNER), edge("a", "ghost")]);
    expect(sorted(forwardReach(dead, "a"))).toEqual([]);
  });
});

describe("reach", () => {
  it("follows loop edges and includes a node on a loop", () => {
    expect(sorted(reach(oneLoop, "c"))).toEqual(["b", "c", "d"]);
  });

  it("goes round a loop inside a loop", () => {
    expect(sorted(reach(nestedLoops, "c"))).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("goes round two crossing loops", () => {
    expect(sorted(reach(crossingLoops, "d"))).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });

  it("leaves out a node that is on no cycle", () => {
    expect(sorted(reach(line, "a"))).toEqual(["b", "c"]);
  });

  it("leads nowhere by an edge to the owner or to a missing node", () => {
    const dead = graph("a", [edge("a", OWNER), loop("a", "ghost")]);
    expect(sorted(reach(dead, "a"))).toEqual([]);
  });
});

describe("forwardCycle", () => {
  it("finds none in a fork and join", () => {
    expect(forwardCycle(forkJoin)).toBeUndefined();
  });

  it("finds none when every cycle goes through a loop edge", () => {
    expect(forwardCycle(nestedLoops)).toBeUndefined();
    expect(forwardCycle(crossingLoops)).toBeUndefined();
  });

  it("gives only the nodes of the cycle", () => {
    const cyclic = graph("a b c", [
      edge("a", "b"),
      edge("b", "c"),
      edge("c", "b"),
    ]);
    expect(turned(forwardCycle(cyclic))).toEqual(["b", "c"]);
  });

  it("gives the nodes of the cycle in its order", () => {
    const cyclic = graph("a b c d", [
      edge("a", "b"),
      edge("b", "d"),
      edge("d", "c"),
      edge("c", "b"),
    ]);
    expect(turned(forwardCycle(cyclic))).toEqual(["b", "d", "c"]);
  });

  it("gives a node with a forward edge to itself", () => {
    expect(forwardCycle(graph("a", [edge("a", "a")]))).toEqual(["a"]);
  });
});

describe("nodesThatReachAnEnd", () => {
  it("includes the ends and leaves out dead ends", () => {
    const g = graph(
      "a b dead done",
      [edge("a", "b"), edge("a", "dead"), edge("b", "done")],
      ["done"],
    );
    expect(sorted(nodesThatReachAnEnd(g))).toEqual(["a", "b", "done"]);
  });

  it("follows loop edges to an end", () => {
    const g = graph(
      "a b done",
      [edge("a", "b"), loop("b", "a"), edge("a", "done", { on: "fail" })],
      ["done"],
    );
    expect(sorted(nodesThatReachAnEnd(g))).toEqual(["a", "b", "done"]);
  });

  it("does not take an edge to the owner or a missing node as an end", () => {
    const g = graph("a b", [edge("a", OWNER), edge("b", "ghost")]);
    expect(sorted(nodesThatReachAnEnd(g))).toEqual([]);
  });
});

describe("alwaysRanBefore", () => {
  it("is empty for the start, even on a loop", () => {
    expect(sorted(alwaysRanBefore(nestedLoops, "a"))).toEqual([]);
  });

  it("is empty for an unreachable node", () => {
    const g = graph("a b lost", [edge("a", "b")]);
    expect(sorted(alwaysRanBefore(g, "lost"))).toEqual([]);
  });

  it("is every earlier node of a line", () => {
    expect(sorted(alwaysRanBefore(line, "c"))).toEqual(["a", "b"]);
  });

  it("leaves out the branches of a fork after their join", () => {
    expect(sorted(alwaysRanBefore(forkJoin, "e"))).toEqual(["a", "d", "s"]);
    expect(sorted(alwaysRanBefore(forkJoin, "d"))).toEqual(["a", "s"]);
  });

  it("is not changed by a loop back", () => {
    expect(sorted(alwaysRanBefore(oneLoop, "d"))).toEqual(["a", "b", "c"]);
  });

  it("counts a path that goes by a loop edge", () => {
    const g = graph("a b c", [edge("a", "b"), edge("b", "c"), loop("a", "c")]);
    expect(sorted(alwaysRanBefore(g, "c"))).toEqual(["a"]);
  });
});

describe("sideBySideMeetings", () => {
  it("finds none in a line", () => {
    expect(sorted(sideBySideMeetings(line))).toEqual([]);
  });

  it("finds the join of a fork and what follows it", () => {
    expect(sorted(sideBySideMeetings(forkJoin))).toEqual(["d", "e"]);
  });

  it("finds none where two different outcomes join", () => {
    const g = graph("a b c d", [
      edge("a", "b"),
      edge("a", "c", { on: "fail" }),
      edge("b", "d"),
      edge("c", "d"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual([]);
  });

  it("does not set an else edge beside a when edge", () => {
    const when = { op: "empty", ref: { parameter: "p" } } as const;
    const g = graph("a b c d", [
      edge("a", "b", { when }),
      edge("a", "c", { else: true }),
      edge("b", "d"),
      edge("c", "d"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual([]);
  });

  it.each(["exhausted", "unchanged"])(
    "sets an %s edge beside the forward edge of a looping outcome",
    (on) => {
      const g = graph("w r x y d", [
        edge("w", "r"),
        loop("r", "w", "fail"),
        edge("r", "x", { on: "fail" }),
        edge("r", "y", { on }),
        edge("x", "d"),
        edge("y", "d"),
      ]);
      expect(sorted(sideBySideMeetings(g))).toEqual(["d"]);
    },
  );

  it("sets an exhausted edge beside the other loop edge of its outcome", () => {
    const g = graph("w r y d", [
      edge("w", "r"),
      loop("r", "w", "fail"),
      loop("r", "y", "fail"),
      edge("r", "d", { on: "exhausted" }),
      edge("y", "d"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual(["d"]);
  });

  it("does not set an exhausted edge beside an outcome that has no loop", () => {
    const g = graph("w r x y d", [
      edge("w", "r"),
      loop("r", "w", "fail"),
      edge("r", "x"),
      edge("r", "y", { on: "exhausted" }),
      edge("x", "d"),
      edge("y", "d"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual([]);
  });

  it("finds the head of one branch when the other leads to it", () => {
    const g = graph("a b c d", [
      edge("a", "b"),
      edge("a", "c"),
      edge("b", "c"),
      edge("c", "d"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual(["c", "d"]);
  });

  it("stops a branch at the fork and at what always ran before it", () => {
    const g = graph("s a b c m", [
      edge("s", "a"),
      edge("a", "b"),
      edge("a", "c"),
      edge("b", "m"),
      edge("c", "m"),
      loop("m", "s"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual(["m"]);
  });

  it("counts a branch that reaches the meeting only by a loop edge", () => {
    const g = graph("a b c d", [
      edge("a", "b"),
      edge("a", "c"),
      edge("b", "d"),
      loop("c", "d"),
    ]);
    expect(sorted(sideBySideMeetings(g))).toEqual(["d"]);
  });
});
