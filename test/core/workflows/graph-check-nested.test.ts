import { describe, it } from "vitest";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import type {
  KnownParts,
  KnownShape,
} from "../../../src/features/workflows/domain/model/graph-check.ts";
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
