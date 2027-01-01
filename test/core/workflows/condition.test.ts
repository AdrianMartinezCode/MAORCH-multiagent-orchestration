import { describe, expect, it } from "vitest";
import {
  type Condition,
  type ConditionValues,
  conditionHolds,
  conditionProblems,
  type ValueRef,
} from "../../../src/features/workflows/domain/model/condition.ts";
import {
  type Graph,
  GraphNode,
  type GraphOutput,
  type ValueType,
} from "../../../src/features/workflows/domain/model/graph.ts";

const typed: readonly GraphOutput[] = (
  ["text", "number", "boolean", "list", "json"] satisfies ValueType[]
).map((type) => ({ name: `a_${type}`, type }));

const agent = {
  id: "dev",
  kind: "agent",
  agent: "coder",
  instructions: "",
  outcomes: ["pass"],
  outputs: typed,
} satisfies GraphNode;

const sub = {
  id: "sub",
  kind: "workflow",
  shape: "review",
  outcomes: ["pass"],
  outputs: typed,
} satisfies GraphNode;

const human = {
  id: "ask",
  kind: "human",
  instructions: "",
  outcomes: ["yes", "no"],
} satisfies GraphNode;

const end = {
  id: "done",
  kind: "end",
  name: "done",
  result: "success",
} satisfies GraphNode;

const over = { parameter: "a_list" };

const graph: Graph = {
  start: "dev",
  nodes: [agent, sub, human, end],
  edges: [],
  parameters: typed.map(({ name, type }) => ({
    name,
    type,
    description: "",
    required: false,
  })),
};

function param(type: ValueType): ValueRef {
  return { parameter: `a_${type}` };
}

function outputs(node: GraphNode): string[] {
  return GraphNode.outputsOf(node)
    .map(({ name, type }) => `${name}:${type}`)
    .sort();
}

const declared = typed.map(({ name, type }) => `${name}:${type}`).sort();

describe("GraphNode.outputsOf", () => {
  it("gives the declared outputs of an agent node and a workflow node", () => {
    expect(outputs(agent)).toEqual(declared);
    expect(outputs(sub)).toEqual(declared);
  });

  it("gives the text of a human node", () => {
    expect(outputs(human)).toEqual(["text:text"]);
  });

  it("gives the choices too when a human may pick several", () => {
    expect(outputs({ ...human, multiple: true })).toEqual([
      "choices:list",
      "text:text",
    ]);
  });

  it("gives nothing for an end node", () => {
    expect(outputs(end)).toEqual([]);
  });

  it("gives results and left_out instead of the outputs with forEach", () => {
    const expected = ["left_out:list", "results:list"];
    expect(outputs({ ...agent, forEach: { over } })).toEqual(expected);
    expect(outputs({ ...sub, forEach: { over } })).toEqual(expected);
  });

  it("gives failed_items too when forEach allows failed items", () => {
    const forEach = { over, allowFailedItems: true };
    const expected = ["failed_items:list", "left_out:list", "results:list"];
    expect(outputs({ ...agent, forEach })).toEqual(expected);
    expect(outputs({ ...sub, forEach })).toEqual(expected);
  });
});

describe("conditionProblems", () => {
  function problems(condition: Condition): readonly string[] {
    return conditionProblems(condition, graph);
  }

  it.each<[string, Condition]>([
    ["eq of text", { op: "eq", ref: param("text"), value: "x" }],
    ["ne of a number", { op: "ne", ref: param("number"), value: 1 }],
    ["eq of a boolean", { op: "eq", ref: param("boolean"), value: true }],
    ["gt of a number", { op: "gt", ref: param("number"), value: 1 }],
    ["lte of a number", { op: "lte", ref: param("number"), value: 1 }],
    ["in of text", { op: "in", ref: param("text"), value: ["x", "y"] }],
    ["in of a number", { op: "in", ref: param("number"), value: [1, 2] }],
    ["in of a boolean", { op: "in", ref: param("boolean"), value: [false] }],
    ["empty of text", { op: "empty", ref: param("text") }],
    ["empty of a list", { op: "empty", ref: param("list") }],
    ["empty of json", { op: "empty", ref: param("json") }],
    [
      "an output of a node",
      { op: "gte", ref: { node: "dev", output: "a_number" }, value: 1 },
    ],
    [
      "the text of a human node",
      { op: "empty", ref: { node: "ask", output: "text" } },
    ],
  ])("finds none in %s", (_name, condition) => {
    expect(problems(condition)).toEqual([]);
  });

  it.each<[string, ValueRef]>([
    ["parameter", { parameter: "nope" }],
    ["node", { node: "nope", output: "a_text" }],
    ["output", { node: "dev", output: "nope" }],
  ])("names an unknown %s", (_name, ref) => {
    const found = problems({ op: "eq", ref, value: "x" });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("nope");
  });

  it.each<[string, unknown]>([
    ["eq of a list", { op: "eq", ref: param("list"), value: "x" }],
    ["ne of json", { op: "ne", ref: param("json"), value: "x" }],
    ["eq with another type", { op: "eq", ref: param("number"), value: "1" }],
    ["ne with another type", { op: "ne", ref: param("boolean"), value: "no" }],
    ["gt of text", { op: "gt", ref: param("text"), value: 1 }],
    ["gte of a boolean", { op: "gte", ref: param("boolean"), value: 1 }],
    ["lt of a list", { op: "lt", ref: param("list"), value: 1 }],
    ["lte with a text value", { op: "lte", ref: param("number"), value: "1" }],
    ["in of a list", { op: "in", ref: param("list"), value: ["x"] }],
    ["in of json", { op: "in", ref: param("json"), value: ["x"] }],
    [
      "in with one wrong item",
      { op: "in", ref: param("number"), value: [1, "2"] },
    ],
    ["empty of a number", { op: "empty", ref: param("number") }],
    ["empty of a boolean", { op: "empty", ref: param("boolean") }],
  ])("reports %s", (_name, condition) => {
    expect(problems(condition as Condition)).not.toEqual([]);
  });

  it("collects the problems of all nested conditions at once", () => {
    const found = problems({
      all: [
        { op: "empty", ref: { parameter: "first" } },
        { any: [{ op: "empty", ref: { parameter: "second" } }] },
        { not: { op: "empty", ref: { parameter: "third" } } },
      ],
    });
    expect(found).toHaveLength(3);
    for (const name of ["first", "second", "third"]) {
      expect(found.join("\n")).toContain(name);
    }
  });
});

describe("conditionHolds", () => {
  const values: ConditionValues = {
    parameters: {
      text: "x",
      number: 5,
      flag: false,
      blank: "",
      none: [],
      bare: {},
      list: [1],
      object: { a: 1 },
      nothing: null,
      unset: undefined,
    },
    outputs: { dev: { score: 5 } },
  };

  function holds(condition: Condition): boolean {
    return conditionHolds(condition, values);
  }

  const text = { parameter: "text" };
  const number = { parameter: "number" };
  const yes: Condition = { op: "eq", ref: text, value: "x" };
  const no: Condition = { op: "eq", ref: text, value: "y" };

  it.each<[Condition, boolean]>([
    [yes, true],
    [no, false],
    [{ op: "eq", ref: { parameter: "flag" }, value: false }, true],
    [{ op: "eq", ref: number, value: "5" }, false],
    [{ op: "ne", ref: text, value: "y" }, true],
    [{ op: "ne", ref: text, value: "x" }, false],
    [{ op: "gt", ref: number, value: 4 }, true],
    [{ op: "gt", ref: number, value: 5 }, false],
    [{ op: "gte", ref: number, value: 5 }, true],
    [{ op: "gte", ref: number, value: 6 }, false],
    [{ op: "lt", ref: number, value: 6 }, true],
    [{ op: "lt", ref: number, value: 5 }, false],
    [{ op: "lte", ref: number, value: 5 }, true],
    [{ op: "lte", ref: number, value: 4 }, false],
    [{ op: "in", ref: text, value: ["w", "x"] }, true],
    [{ op: "in", ref: text, value: ["w"] }, false],
    [{ op: "empty", ref: { parameter: "blank" } }, true],
    [{ op: "empty", ref: { parameter: "none" } }, true],
    [{ op: "empty", ref: { parameter: "bare" } }, true],
    [{ op: "empty", ref: text }, false],
    [{ op: "empty", ref: { parameter: "list" } }, false],
    [{ op: "empty", ref: { parameter: "object" } }, false],
  ])("reads %j as %s", (condition, expected) => {
    expect(holds(condition)).toBe(expected);
  });

  it("reads the output of a node", () => {
    const ref = { node: "dev", output: "score" };
    expect(holds({ op: "eq", ref, value: 5 })).toBe(true);
  });

  it.each<[string, ValueRef]>([
    ["a null parameter", { parameter: "nothing" }],
    ["an undefined parameter", { parameter: "unset" }],
    ["a parameter not given", { parameter: "ghost" }],
    ["a parameter named constructor", { parameter: "constructor" }],
    ["an output of a node with none", { node: "ghost", output: "score" }],
    ["an output not given", { node: "dev", output: "ghost" }],
    ["an output named constructor", { node: "dev", output: "constructor" }],
  ])("makes empty true and all else false for %s", (_name, ref) => {
    expect(holds({ op: "empty", ref })).toBe(true);
    expect(holds({ not: { op: "empty", ref } })).toBe(false);
    const comparisons: Condition[] = [
      { op: "eq", ref, value: "x" },
      { op: "ne", ref, value: "x" },
      { op: "gt", ref, value: 0 },
      { op: "gte", ref, value: 0 },
      { op: "lt", ref, value: 0 },
      { op: "lte", ref, value: 0 },
      { op: "in", ref, value: ["x"] },
    ];
    for (const comparison of comparisons) {
      expect(holds(comparison)).toBe(false);
      expect(holds({ not: comparison })).toBe(true);
    }
  });

  it("is false for gt, gte, lt and lte on a value that is not a number", () => {
    for (const op of ["gt", "gte"] as const) {
      expect(holds({ op, ref: text, value: 0 })).toBe(false);
    }
    for (const op of ["lt", "lte"] as const) {
      expect(holds({ op, ref: { parameter: "blank" }, value: 1 })).toBe(false);
    }
  });

  it("needs every condition of all, and none is true", () => {
    expect(holds({ all: [yes, yes] })).toBe(true);
    expect(holds({ all: [yes, no] })).toBe(false);
    expect(holds({ all: [] })).toBe(true);
  });

  it("needs one condition of any, and none is false", () => {
    expect(holds({ any: [no, yes] })).toBe(true);
    expect(holds({ any: [no, no] })).toBe(false);
    expect(holds({ any: [] })).toBe(false);
  });

  it("turns a condition round with not", () => {
    expect(holds({ not: no })).toBe(true);
    expect(holds({ not: yes })).toBe(false);
  });
});
