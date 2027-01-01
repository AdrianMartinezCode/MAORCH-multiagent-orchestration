// Loop edges: where they may lead, and what they may start.

import { describe, it } from "vitest";
import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  added,
  agent,
  changed,
  edge,
  end,
  expectOne,
  expectValid,
  forked,
  looped,
} from "./support/check.ts";

const twice = { maxTimes: 2 };
const loops = { outcomes: ["done", "again"] };

/** A loop edge from `from` to `to`, and the `exhausted` edge it needs. */
function loop(from: string, to: string): GraphEdge[] {
  return [edge(from, to, "again", twice), edge(from, "done", "exhausted")];
}

describe("a loop edge leads back", () => {
  /** a -> b -> done, with a loop edge from a to `to`. */
  function fromA(to: string): Graph {
    return {
      start: "a",
      nodes: [agent("a", loops), agent("b"), end("done")],
      edges: [edge("a", "b"), edge("b", "done"), ...loop("a", to)],
    };
  }

  it("refuses a loop edge to a later node", () => {
    expectOne(fromA("b"), "a -again-> b", /does not lead back/);
  });

  it("refuses a loop edge to a node on the side", () => {
    const graph = added(fromA("c"), [agent("c")], [edge("c", "done")]);
    expectOne(graph, "a -again-> c", /does not lead back/);
  });

  it("refuses a loop edge to the owner", () => {
    expectOne(fromA(OWNER), `a -again-> ${OWNER}`, /does not lead back/);
  });

  it.each([
    ["its own node", "b"],
    ["an earlier node", "a"],
  ])("takes a loop edge to %s", (_name, to) => {
    const edges = looped.edges.map((e) => (e.maxTimes ? { ...e, to } : e));
    expectValid({ ...looped, edges });
  });
});

describe("a loop edge into a join all", () => {
  /** `forked` with k between the join j and the end, looping back to j. */
  const after: Graph = {
    ...forked,
    nodes: [...forked.nodes, agent("k", loops)],
    edges: [
      ...forked.edges.filter((e) => e.from !== "j"),
      edge("j", "k"),
      edge("k", "done"),
      ...loop("k", "j"),
    ],
  };

  it("is taken from a node after the join", () => {
    expectValid(after);
  });

  it("is taken from the join to itself", () => {
    const graph = changed(forked, "j", loops);
    expectValid(added(graph, [], loop("j", "j")));
  });

  it("is refused when a branch reaches its source without the join", () => {
    const graph = changed(added(after, [], [edge("x", "k")]), "k", {
      join: "some",
    });
    expectOne(graph, "k -again-> j", /not every way from the start/);
  });

  it("is taken when the join is the start", () => {
    expectValid({
      start: "j",
      nodes: [agent("j", { join: "all" }), agent("k", loops), end("done")],
      edges: [edge("j", "k"), edge("k", "done"), ...loop("k", "j")],
    });
  });

  it("takes a fix that loops back to two side-by-side reviewers", () => {
    const nodes: GraphNode[] = [
      agent("s"),
      // The loop is a second way into each reviewer, so check 10 asks for a join.
      agent("r1", { join: "some" }),
      agent("r2", { join: "some" }),
      agent("fix", { ...loops, join: "all" }),
      end("done"),
    ];
    expectValid({
      start: "s",
      nodes,
      edges: [
        edge("s", "r1"),
        edge("s", "r2"),
        edge("r1", "fix"),
        edge("r2", "fix"),
        edge("fix", "r1", "again", twice),
        ...loop("fix", "r2"),
        edge("fix", "done"),
      ],
    });
  });
});

describe("an input from a branch that another branch leads to", () => {
  it("is refused at the join all unless optional", () => {
    const graph: Graph = {
      start: "s",
      nodes: [
        agent("s"),
        agent("a", { outcomes: ["pass", "fail"] }),
        agent("b", {
          join: "all",
          outputs: [{ name: "findings", type: "list" }],
        }),
        agent("t", {
          join: "all",
          inputs: [{ node: "b", output: "findings" }],
        }),
        end("done"),
      ],
      edges: [
        edge("s", "a"),
        edge("s", "b"),
        edge("a", "b", "pass"),
        edge("a", "t", "fail"),
        edge("b", "t"),
        edge("t", "done"),
      ],
    };
    expectOne(graph, "node t", /may not have returned/);
  });
});
