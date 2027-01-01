// Loop edges: where they may lead, and what they may start.

import { describe, it } from "vitest";
import {
  type Graph,
  type GraphEdge,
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
    const nodes = [
      agent("s"),
      agent("r1"),
      agent("r2"),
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

describe("the join of a fix that loops back to two reviewers", () => {
  const verdicts = { outcomes: ["pass", "fail"] };
  const reviewed: Graph = {
    start: "build",
    nodes: [
      agent("build"),
      agent("r1", verdicts),
      agent("r2", verdicts),
      agent("fix", { join: "some" }),
      agent("merge", { join: "all" }),
      end("done"),
    ],
    edges: [
      edge("build", "r1"),
      edge("build", "r2"),
      edge("r1", "fix", "fail"),
      edge("r2", "fix", "fail"),
      edge("fix", "r1", "done", twice),
      edge("fix", "r2", "done", twice),
      edge("fix", "done", "exhausted"),
      edge("r1", "merge", "pass"),
      edge("r2", "merge", "pass"),
      edge("merge", "done"),
    ],
  };

  it("is not needed where only a loop edge adds a way in", () => {
    expectValid(reviewed);
  });

  it("is not needed for two forward edges from one node", () => {
    const graph = changed(reviewed, "build", { outcomes: ["done", "partly"] });
    expectValid(added(graph, [], [edge("build", "r1", "partly")]));
  });

  it.each(["fix", "merge"])("is still needed at %s", (id) => {
    const graph = changed(reviewed, id, { join: undefined });
    expectOne(graph, `node ${id}`, /Side-by-side/);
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
