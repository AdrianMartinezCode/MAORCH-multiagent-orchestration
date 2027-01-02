import { describe, expect, it } from "vitest";
import {
  GRAPH_CAPS,
  type Graph,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";
import {
  added,
  agent,
  changed,
  edge,
  end,
  expectOne,
  expectValid,
  forked,
  line,
  looped,
} from "./support/check.ts";
import { known } from "./support/graphs.ts";

/** A line of `count` agent nodes and one end. */
function chain(count: number): Graph {
  const ids = Array.from({ length: count }, (_, i) => `n${i}`);
  return {
    start: "n0",
    nodes: [...ids.map((id) => agent(id)), end("done")],
    edges: ids.map((id, i) => edge(id, ids[i + 1] ?? "done")),
  };
}

function loopedTimes(maxTimes: number): Graph {
  const edges = looped.edges.map((e) =>
    e.maxTimes === undefined ? e : { ...e, maxTimes },
  );
  return { ...looped, edges };
}

function each(max: number): Graph {
  const parameters = [
    { name: "p", type: "list" as const, description: "", required: true },
  ];
  const forEach = { over: { parameter: "p" }, max };
  return changed({ ...line, parameters }, "b", { forEach });
}

describe("checkGraph of the caps", () => {
  it("finds nothing at the caps", () => {
    expectValid(loopedTimes(10));
    expectValid(changed(looped, "a", { maxRuns: 10 }));
    expectValid(chain(39));
    expectValid(each(20));
    expectValid({ ...line, limits: { maxExecutions: 100 } });
  });

  it("reports maxTimes of 11", () => {
    expectOne(loopedTimes(11), "b -again-> a");
  });

  it("reports maxRuns of 11", () => {
    expectOne(changed(looped, "a", { maxRuns: 11 }), "node a");
  });

  it("reports maxRuns on a node that no loop edge enters", () => {
    expectOne(changed(line, "b", { maxRuns: 2 }), "node b", /loop edge/);
  });

  it("caps the retries of a node at 3", () => {
    expect(GRAPH_CAPS.retries).toBe(3);
  });

  it("finds nothing in a retry of 3", () => {
    expectValid(changed(line, "b", { retry: 3 }));
  });

  it("reports a retry of 4", () => {
    expectOne(changed(line, "b", { retry: 4 }), "node b", /from 0 to 3/);
  });

  it("reports 41 nodes", () => {
    expectOne(chain(40), "graph");
  });

  it("reports a forEach max of 21", () => {
    expectOne(each(21), "node b");
  });

  it("reports maxExecutions of 101", () => {
    expectOne({ ...line, limits: { maxExecutions: 101 } }, "graph");
  });
});

/** `line` with `count` edges in all. */
function withEdges(count: number): Graph {
  const more = Array.from({ length: count - line.edges.length }, () =>
    edge("a", "b"),
  );
  return added(line, [], more);
}

/** `line` with `count` outcomes on b, each with its edge. */
function withOutcomes(count: number): Graph {
  const outcomes = Array.from({ length: count }, (_, i) => `o${i}`);
  const edges = [edge("a", "b"), ...outcomes.map((o) => edge("b", "done", o))];
  return { ...changed(line, "b", { outcomes }), edges };
}

describe("checkGraph of the caps on edges and outcomes", () => {
  const tooMany = (at: string, text: RegExp) => ({
    at,
    problem: expect.stringMatching(text),
  });
  const edges = tooMany("graph", /at most 200 edges/);
  const outcomes = tooMany("node b", /at most 10 outcomes/);

  it("caps a graph at 200 edges and a node at 10 outcomes", () => {
    expect(GRAPH_CAPS.edges).toBe(200);
    expect(GRAPH_CAPS.outcomes).toBe(10);
  });

  it("reports 201 edges", () => {
    expect(checkGraph(withEdges(201), known)).toContainEqual(edges);
  });

  it("reports nothing about 200 edges", () => {
    expect(checkGraph(withEdges(200), known)).not.toContainEqual(edges);
  });

  it("reports a node with 11 outcomes", () => {
    expect(checkGraph(withOutcomes(11), known)).toContainEqual(outcomes);
  });

  it("reports nothing about 10 outcomes", () => {
    expect(checkGraph(withOutcomes(10), known)).not.toContainEqual(outcomes);
  });
});

describe("checkGraph of joins", () => {
  it("reports a meeting without join", () => {
    expectOne(changed(forked, "j", { join: undefined }), "node j", /join/i);
  });

  it("needs no join on the nodes after a join", () => {
    const edges = forked.edges.filter((e) => e.from !== "j");
    const g = added(
      { ...forked, edges },
      [agent("k")],
      [edge("j", "k"), edge("k", "done")],
    );
    expectValid(g);
  });
});

describe("checkGraph of the policy check_writes", () => {
  const writes = changed(
    changed(line, "a", { tags: ["writes"], outcomes: ["done", "skip"] }),
    "b",
    { tags: ["checks"] },
  );
  const bypass = added(writes, [], [edge("a", "done", "skip")]);
  const checked = added(writes, [], [edge("a", "b", "skip")]);

  it("finds nothing when every way to an end passes a check", () => {
    expectValid({ ...checked, policies: ["check_writes"] });
  });

  it("reports a writes node with a way to an end past no check", () => {
    expectOne({ ...bypass, policies: ["check_writes"] }, "node a");
  });

  it("reports nothing without the policy", () => {
    expectValid(bypass);
  });
});

describe("checkGraph of several faults", () => {
  it("returns every problem at once", () => {
    const g = added(
      changed(changed(line, "a", { instructions: "{{nope}}" }), "b", {
        agent: "ghost",
      }),
      [],
      [edge("b", "done", "nope")],
    );
    const found = checkGraph(
      {
        ...g,
        parameters: [
          {
            name: "p",
            type: "number",
            description: "",
            required: false,
            default: "x",
          },
        ],
        limits: { maxExecutions: 101 },
      },
      known,
    );
    expect(found.map((p) => p.at).sort()).toEqual([
      "b -nope-> done",
      "graph",
      "node a",
      "node b",
      "parameter p",
    ]);
  });
});
