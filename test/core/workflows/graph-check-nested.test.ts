import { describe, expect, it } from "vitest";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import type {
  KnownParts,
  KnownShape,
} from "../../../src/features/workflows/domain/model/graph-check.ts";
import {
  agentParameters,
  effortParameters,
} from "../../../src/features/workflows/domain/model/graph-check-nested.ts";
import { changed, expectOne, expectValid, line } from "./support/check.ts";
import { known } from "./support/graphs.ts";

const parameter = { description: "", required: true };

const sub: KnownShape = {
  parameters: [
    { ...parameter, name: "title", type: "text" },
    { ...parameter, name: "mode", type: "text", default: "x" },
    { ...parameter, name: "size", type: "number", required: false },
  ],
  ends: ["done"],
  outputs: [{ name: "report", type: "text" }],
  depth: 0,
  agentParameters: [],
  effortParameters: [],
};

function parts(shape: Partial<KnownShape> = {}, self?: string): KnownParts {
  return {
    ...known,
    shapes: { sub: { ...sub, ...shape } },
    ...(self === undefined ? {} : { self }),
  };
}

/** `line` with b running the shape `sub`, and fields of b replaced. */
function nesting(fields: Record<string, unknown> = {}): Graph {
  const graph: Graph = {
    ...line,
    parameters: [
      { ...parameter, name: "name", type: "text" },
      { ...parameter, name: "count", type: "number" },
      { ...parameter, name: "items", type: "list" },
    ],
  };
  const typed = changed(graph, "a", {
    outputs: [
      { name: "text", type: "text" },
      { name: "total", type: "number" },
    ],
  });
  return changed(typed, "b", {
    kind: "workflow",
    agent: undefined,
    instructions: undefined,
    shape: "sub",
    with: { title: "x" },
    ...fields,
  });
}

describe("checkGraph of nested shapes", () => {
  it("finds nothing in a workflow node that fits its shape", () => {
    const outputs = [{ name: "report", type: "text" }];
    expectValid(nesting({ outputs }), parts());
  });

  it("finds nothing in a shape that nests two levels", () => {
    expectValid(nesting(), parts({ depth: 2, nests: ["c", "d"] }));
  });

  it("reports a shape that nests three levels", () => {
    expectOne(nesting(), "node b", undefined, parts({ depth: 3 }));
  });

  it("reports a shape that is the graph itself", () => {
    expectOne(nesting(), "node b", /itself|contain/i, parts({}, "sub"));
  });

  it("reports a shape that contains the graph", () => {
    const shapes = parts({ depth: 1, nests: ["me"] }, "me");
    expectOne(nesting(), "node b", /itself|contain/i, shapes);
  });

  it("reports an unknown shape", () => {
    expectOne(nesting({ shape: "ghost" }), "node b", undefined, parts());
  });

  it("reports an end of the shape that is not among the outcomes", () => {
    const shapes = parts({ ends: ["done", "failed"] });
    expectOne(nesting(), "node b", undefined, shapes);
  });

  it("reports an outcome that is no end of the shape", () => {
    const g = nesting({ outcomes: ["done", "extra"] });
    const edges = [...g.edges, { from: "b", to: "done", on: "extra" }];
    expectOne({ ...g, edges }, "node b", undefined, parts());
  });

  it("reports a declared output that the shape lacks", () => {
    const outputs = [{ name: "nope", type: "text" }];
    expectOne(nesting({ outputs }), "node b", undefined, parts());
  });
});

describe("checkGraph of the with of a workflow node", () => {
  it.each<[string, Record<string, unknown>]>([
    ["a parameter", { title: { parameter: "name" } }],
    ["an output", { title: { node: "a", output: "text" } }],
  ])("finds nothing in a value from %s of the right type", (_name, values) => {
    expectValid(nesting({ with: values }), parts());
  });

  it("finds nothing in the item of a forEach", () => {
    const forEach = { over: { parameter: "items" } };
    expectValid(nesting({ with: { title: { item: true } }, forEach }), parts());
  });

  it.each<[string, Record<string, unknown>]>([
    ["an unknown name", { title: "x", nope: 1 }],
    ["a missing required parameter without default", {}],
    ["a fixed value of the wrong type", { title: 5 }],
    ["a parameter of the wrong type", { title: { parameter: "count" } }],
    ["an output of the wrong type", { title: { node: "a", output: "total" } }],
    ["an item without forEach", { title: { item: true } }],
  ])("reports %s", (_name, values) => {
    expectOne(nesting({ with: values }), "node b", undefined, parts());
  });
});

describe("checkGraph of a with for a list with min_items", () => {
  it("reports a fixed value with too few items", () => {
    const list = { ...parameter, name: "title", type: "list" as const };
    const shapes = parts({ parameters: [{ ...list, minItems: 2 }] });
    const g = nesting({ with: { title: ["x"] } });
    expectOne(g, "node b", /at least/, shapes);
  });
});

describe("checkGraph of a with that looks like a reference", () => {
  const json: Partial<KnownShape> = {
    parameters: [{ ...parameter, name: "title", type: "json" }],
  };
  const forms = /(?=.*"parameter")(?=.*"output")(?=.*"item")/s;

  it.each([
    { node: "a", outptu: "x" },
    { parameter: "p", extra: 1 },
    { item: 1 },
  ])("reports %j and shows the three forms", (title) => {
    expectOne(nesting({ with: { title } }), "node b", forms, parts(json));
  });

  it("finds nothing in an object without the fields of a reference", () => {
    expectValid(nesting({ with: { title: { other: 1 } } }), parts(json));
  });
});

describe("checkGraph of efforts", () => {
  const chooses = parts({ effortParameters: ["title"] });
  const huge = { name: "e", type: "text" as const, description: "" };

  it.each<[string, Record<string, unknown>]>([
    ["an output", { with: { title: { node: "a", output: "text" } } }],
    [
      "an item",
      {
        with: { title: { item: true } },
        forEach: { over: { parameter: "items" } },
      },
    ],
  ])("reports an effort from %s without allowed values", (_name, fields) => {
    const both = /(?=.*effort)(?=.*allowed)/s;
    expectOne(nesting(fields), "node b", both, chooses);
  });

  it("reports a fixed value in with that is no effort", () => {
    const g = nesting({ with: { title: "huge" } });
    expectOne(g, "node b", /effort/, chooses);
  });

  it.each<[string, Record<string, unknown>]>([
    ["a default", { default: "huge" }],
    ["an allowed value", { allowed: ["low", "huge"] }],
  ])("reports %s of a node's effort that is no effort", (_name, extra) => {
    const parameters = [{ ...huge, required: false, ...extra }];
    const g = changed(line, "a", { effort: { parameter: "e" } });
    expectOne({ ...g, parameters }, "parameter e");
  });

  it("reports a default passed on as an effort that is no effort", () => {
    const g = nesting({ with: { title: { parameter: "name" } } });
    const parameters = (g.parameters ?? []).map((p) =>
      p.name === "name" ? { ...p, default: "huge" } : p,
    );
    expectOne({ ...g, parameters }, "parameter name", undefined, chooses);
  });
});

describe("effortParameters", () => {
  it("names the parameters that choose the effort of a node, each once", () => {
    const fields = { effort: { parameter: "e" } };
    const graph = changed(changed(line, "a", fields), "b", fields);
    expect(effortParameters(graph, {})).toEqual(["e"]);
  });

  it("names a parameter passed on to one that chooses an effort", () => {
    const graph = nesting({ with: { title: { parameter: "name" } } });
    const shapes = { sub: { ...sub, effortParameters: ["title"] } };
    expect(effortParameters(graph, shapes)).toEqual(["name"]);
  });
});

describe("checkGraph of a with that chooses an agent", () => {
  const chooses = { agentParameters: ["title"] };
  const [title, ...others] = sub.parameters as [
    (typeof sub.parameters)[number],
    ...(typeof sub.parameters)[number][],
  ];
  const limited = {
    ...chooses,
    parameters: [{ ...title, allowed: ["x"] }, ...others],
  };
  const output = { with: { title: { node: "a", output: "text" } } };
  const item = {
    with: { title: { item: true } },
    forEach: { over: { parameter: "items" } },
  };

  it.each([
    ["an output", output],
    ["an item", item],
  ])("reports %s without a list of allowed values", (_name, fields) => {
    expectOne(nesting(fields), "node b", /allowed/, parts(chooses));
  });

  it.each([
    ["an output", output],
    ["an item", item],
  ])("finds nothing in %s when allowed values are listed", (_name, fields) => {
    expectValid(nesting(fields), parts(limited));
  });

  it.each([
    ["a fixed value", "x"],
    ["a parameter", { parameter: "name" }],
  ])("asks for no allowed list with %s", (_name, value) => {
    expectValid(nesting({ with: { title: value } }), parts(chooses));
  });
});

describe("agentParameters", () => {
  const shapes = { sub: { ...sub, agentParameters: ["title"] } };

  it("names the parameters that choose the agent of a node, each once", () => {
    const who = { agent: { parameter: "who" } };
    const graph = changed(changed(line, "a", who), "b", who);
    expect(agentParameters(graph, {})).toEqual(["who"]);
  });

  it("names a parameter passed on to one that chooses an agent further down", () => {
    const graph = nesting({ with: { title: { parameter: "name" } } });
    expect(agentParameters(graph, shapes)).toEqual(["name"]);
  });

  it("names no parameter passed on to one that chooses no agent", () => {
    const graph = nesting({
      with: { title: "x", mode: { parameter: "name" } },
    });
    expect(agentParameters(graph, shapes)).toEqual([]);
  });
});
