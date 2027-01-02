import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphParameter,
  OWNER,
  type ValueType,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";
import {
  changed,
  expectOne,
  expectValid,
  forked,
  line,
  looped,
} from "./support/check.ts";
import { known } from "./support/graphs.ts";

function parameter(
  type: ValueType,
  extra: Partial<GraphParameter> = {},
): GraphParameter {
  return { name: "p", type, description: "", required: false, ...extra };
}

/** `line` with a parameter `p` of `type` and fields of node b replaced. */
function withP(type: ValueType, fields: Record<string, unknown>): Graph {
  return changed({ ...line, parameters: [parameter(type)] }, "b", fields);
}

describe("checkGraph of instructions and inputs", () => {
  it.each(["{{nope}}", "{{a.b}}"])(
    "reports instructions with %s",
    (instructions) => {
      expectOne(changed(line, "b", { instructions }), "node b");
    },
  );

  it.each(["{{undeclared}}", "{{a.b}}"])(
    "reports acceptance with %s",
    (acceptance) => {
      const g = changed(line, "b", { acceptance });
      expectOne(g, "node b", /acceptance/);
    },
  );

  it("finds nothing in acceptance that names a declared parameter", () => {
    expectValid(withP("text", { acceptance: "{{p}}" }));
  });

  it("reports an input that names an unknown node", () => {
    const inputs = [{ node: "ghost", output: "x" }];
    expectOne(changed(line, "b", { inputs }), "node b");
  });

  it("reports an input that names an unknown output", () => {
    const inputs = [{ node: "a", output: "nope" }];
    expectOne(changed(line, "b", { inputs }), "node b");
  });

  it("reports an input from a node that may not have returned", () => {
    const inputs = [{ node: "b", output: "note" }];
    expectOne(changed(looped, "a", { inputs }), "node a");
  });

  it("finds nothing when such an input is optional", () => {
    const inputs = [{ node: "b", output: "note", optional: true }];
    expectValid(changed(looped, "a", { inputs }));
  });
});

describe("checkGraph of shared contexts", () => {
  it("finds nothing for the context of an earlier node of one agent", () => {
    expectValid(changed(line, "b", { context: { sameAs: "a" } }));
  });

  it("reports sameAs of an unknown node", () => {
    const context = { sameAs: "ghost" };
    expectOne(changed(line, "b", { context }), "node b");
  });

  it("reports sameAs of a node with another agent", () => {
    const g = changed(line, "a", { agent: "architect" });
    expectOne(changed(g, "b", { context: { sameAs: "a" } }), "node b");
  });

  it("reports sameAs of a node that has not returned before", () => {
    expectOne(changed(line, "a", { context: { sameAs: "b" } }), "node a");
  });

  it("reports two nodes that share a context side by side", () => {
    const context = { sameAs: "s" };
    const g = changed(changed(forked, "x", { context }), "y", { context });
    const found = checkGraph(g, known);
    expect(found).toHaveLength(1);
    expect(found[0]?.at).toMatch(/^node [xy]$/);
    expect(found[0]?.problem).toMatch(/conversation|context/i);
  });

  it("reports two writes nodes side by side that share a worktree", () => {
    const fields = { context: { sameAs: "s" }, tags: ["writes"] };
    const g = changed(changed(forked, "x", fields), "y", fields);
    const found = checkGraph(g, known);
    expect(found).toHaveLength(1);
    expect(found[0]?.problem).toMatch(/worktree/i);
  });

  it("reports a node with both forEach and sameAs", () => {
    const g = withP("list", {
      context: { sameAs: "a" },
      forEach: { over: { parameter: "p" } },
    });
    expectOne(g, "node b");
  });
});

describe("checkGraph of agents, parameters and documents", () => {
  it.each(["dev", OWNER, ["builder", "reviewer"]])(
    "finds nothing for the agent %j",
    (agent) => {
      expectValid(changed(line, "b", { agent }));
    },
  );

  it.each(["ghost", ["builder", "ghost"]])(
    "reports the unknown agent of %j",
    (agent) => {
      expectOne(changed(line, "b", { agent }), "node b");
    },
  );

  it("finds nothing for an agent parameter of type text", () => {
    expectValid(withP("text", { agent: { parameter: "p" } }));
  });

  it("reports an agent parameter that is not declared", () => {
    const agent = { parameter: "who" };
    expectOne(changed(line, "b", { agent }), "node b");
  });

  it("reports an agent parameter that is not text", () => {
    expectOne(withP("number", { agent: { parameter: "p" } }), "node b");
  });

  it("reports forEach over a parameter that is not a list", () => {
    const forEach = { over: { parameter: "p" } };
    expectOne(withP("text", { forEach }), "node b");
  });

  it("reports forEach over an output that is not a list", () => {
    const g = changed(line, "a", { outputs: [{ name: "t", type: "text" }] });
    const forEach = { over: { node: "a", output: "t" } };
    expectOne(changed(g, "b", { forEach }), "node b");
  });

  it("reports a default of the wrong type", () => {
    const parameters = [parameter("number", { default: "x" })];
    expectOne({ ...line, parameters }, "parameter p");
  });

  it("reports a default that is not allowed", () => {
    const parameters = [
      parameter("text", { default: "c", allowed: ["a", "b"] }),
    ];
    expectOne({ ...line, parameters }, "parameter p");
  });

  it.each<[string, ValueType, Partial<GraphParameter>, RegExp]>([
    ["on a type that is no list", "text", { minItems: 1 }, /min_items.*list/],
    ["of 0", "list", { minItems: 0 }, /min_items/],
    ["that is no whole number", "list", { minItems: 1.5 }, /min_items/],
    [
      "above the items of the default",
      "list",
      { minItems: 2, default: ["x"] },
      /min_items/,
    ],
  ])("reports min_items %s", (_, type, extra, problem) => {
    const parameters = [parameter(type, extra)];
    expectOne({ ...line, parameters }, "parameter p", problem);
  });

  it("finds nothing in a list default with enough items for min_items", () => {
    const parameters = [parameter("list", { minItems: 1, default: ["x"] })];
    expectValid({ ...line, parameters });
  });

  it("reports an unknown document on a node", () => {
    expectOne(changed(line, "b", { documents: ["nope"] }), "node b");
  });
});
