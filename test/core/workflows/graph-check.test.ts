import { describe, it } from "vitest";
import { OWNER } from "../../../src/features/workflows/domain/model/graph.ts";
import {
  added,
  agent,
  changed,
  edge,
  end,
  expectOne,
  expectValid,
  line,
  looped,
} from "./support/check.ts";
import { devChange, verifyChange } from "./support/graphs.ts";

describe("checkGraph of valid graphs", () => {
  it("finds nothing in devChange", () => {
    expectValid(devChange);
  });

  it("finds nothing in verifyChange", () => {
    expectValid(verifyChange);
  });
});

describe("checkGraph of the parts of a graph", () => {
  it("reports a start that names no node", () => {
    expectOne({ ...line, start: "ghost" }, "graph");
  });

  it("reports a graph without an end node", () => {
    const noEnd = {
      ...line,
      nodes: [agent("a"), agent("b")],
      edges: [edge("a", "b"), edge("b", OWNER)],
    };
    expectOne(noEnd, "graph");
  });

  it("reports a duplicate node id", () => {
    expectOne(added(line, [agent("b")]), "node b");
  });

  it("reports an edge to a missing node", () => {
    expectOne(added(line, [], [edge("b", "ghost")]), "b -done-> ghost");
  });

  it("reports an edge from a missing node", () => {
    expectOne(added(line, [], [edge("ghost", "done")]), "ghost -done-> done");
  });

  it("reports an edge on what is not an outcome of its node", () => {
    expectOne(added(line, [], [edge("b", "done", "nope")]), "b -nope-> done");
  });

  it("reports the same edge twice", () => {
    expectOne(added(line, [], [edge("b", "done")]), "b -done-> done");
  });

  it("reports a node with the id of the owner", () => {
    const owner = {
      start: OWNER,
      nodes: [agent(OWNER), end("done")],
      edges: [edge(OWNER, "done")],
    };
    expectOne(owner, `node ${OWNER}`);
  });

  it("reports an outcome named error", () => {
    const g = changed(line, "b", { outcomes: ["done", "error"] });
    expectOne(added(g, [], [edge("b", "done", "error")]), "node b");
  });

  it("reports an outcome named exhausted", () => {
    const g = changed(looped, "b", {
      outcomes: ["done", "again", "exhausted"],
    });
    expectOne(g, "node b");
  });

  it("reports an outcome named unchanged", () => {
    const g = changed(looped, "b", {
      outcomes: ["done", "again", "unchanged"],
    });
    const unchanged = edge("b", "done", "unchanged", { output: "found" });
    expectOne(added(g, [], [unchanged]), "node b");
  });

  it("reports a duplicate outcome name", () => {
    expectOne(changed(line, "b", { outcomes: ["done", "done"] }), "node b");
  });

  it("reports a duplicate output name", () => {
    const out = { name: "x", type: "text" };
    expectOne(changed(line, "b", { outputs: [out, out] }), "node b");
  });

  it("reports the second of two ends with one name", () => {
    const g = added(
      line,
      [end("other", "done")],
      [edge("b", "other", "error")],
    );
    expectOne(g, "node other");
  });

  const parameter = (name: string) => ({
    name,
    type: "text" as const,
    description: "",
    required: false,
  });

  it("reports a duplicate parameter", () => {
    const parameters = [parameter("p"), parameter("p")];
    expectOne({ ...line, parameters }, "parameter p");
  });

  it("reports a parameter name with a space", () => {
    const parameters = [parameter("my name")];
    expectOne({ ...line, parameters }, "parameter my name");
  });
});

describe("checkGraph of the paths", () => {
  it("reports a cycle of forward edges", () => {
    const g = added(line, [], [edge("b", "a", "error")]);
    expectOne(g, "graph", /cycle/i);
  });

  it("reports a node that is unreachable from the start", () => {
    const g = added(line, [agent("lost")], [edge("lost", "done")]);
    expectOne(g, "node lost");
  });

  it("reports a node that cannot reach an end", () => {
    const g = added(
      line,
      [agent("dead")],
      [edge("a", "dead", "error"), edge("dead", OWNER)],
    );
    expectOne(g, "node dead");
  });
});
