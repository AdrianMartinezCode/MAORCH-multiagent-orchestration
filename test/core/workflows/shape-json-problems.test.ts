import { describe, expect, it } from "vitest";
import {
  readGraph,
  readShapeContent,
} from "../../../src/features/workflows/adapters/out/json/shape-json.mapper.ts";
import type { GraphProblem } from "../../../src/features/workflows/domain/model/graph-check-problem.ts";
import { problemsOf, readValue } from "./support/shape-json.ts";

const node = (extra: object = {}) => ({
  id: "a",
  kind: "agent",
  agent: "builder",
  instructions: "",
  outcomes: ["done"],
  ...extra,
});
const human = (extra: object = {}) => ({
  id: "h",
  kind: "human",
  instructions: "",
  outcomes: ["yes"],
  ...extra,
});
const flow = (extra: object = {}) => ({
  id: "w",
  kind: "workflow",
  shape: "sub",
  outcomes: ["done"],
  ...extra,
});
const ending = (extra: object = {}) => ({
  id: "e",
  kind: "end",
  name: "e",
  result: "success",
  ...extra,
});
const link = (extra: object = {}) => ({
  from: "a",
  to: "b",
  on: "done",
  ...extra,
});
const param = (extra: object = {}) => ({
  name: "p",
  type: "text",
  description: "",
  required: true,
  ...extra,
});
const graph = (extra: object = {}) => ({
  start: "a",
  nodes: [node()],
  edges: [],
  ...extra,
});
const shape = (extra: object = {}) => ({
  name: "s",
  title: "",
  description: "",
  when_to_use: "",
  not_for: "",
  ...graph(),
  ...extra,
});

const inNode = (n: object) => graph({ nodes: [n] });
const inEdge = (extra: object) => graph({ edges: [link(extra)] });
const inParam = (extra: object) => graph({ parameters: [param(extra)] });
const inWhen = (when: unknown) => inEdge({ when });

const EDGE = "a -done-> b";
const ref = { parameter: "p" };

/** A dotted field with an entry of a list, as `x.0.y` or `x[0].y`. */
const entry = (list: string, field: string) =>
  new RegExp(`\`${list}(\\.0|\\[0\\])\\.${field}\``);

/** One short problem, in words. */
function expectOne(
  found: readonly GraphProblem[],
  at: string,
  says: readonly (string | RegExp)[],
): void {
  expect(found.map((p) => p.at)).toEqual([at]);
  const problem = found[0]?.problem ?? "";
  for (const part of says) expect(problem).toMatch(part);
  expect(problem.length).toBeLessThan(300);
  expect(problem).not.toMatch(/invalid_|"code"|"path"|ZodError/);
}

type Row = [string, unknown, string, ...(string | RegExp)[]];

const report = (rows: Row[]) =>
  it.each(rows)("reports %s", (_, json, at, ...says) => {
    expectOne(problemsOf(readGraph(json)), at, says);
  });

describe("a value that is not an object", () => {
  // Each in its own row, so that `[]` is not spread into no argument.
  it.each([[null], [undefined], [[]], ["graph"], [3]])("reports %j", (json) => {
    expectOne(problemsOf(readGraph(json)), "graph", [/object/]);
    expectOne(problemsOf(readShapeContent(json)), "graph", [/object/]);
  });

  const third = [node(), node({ id: "b" }), 3];
  report([
    ["a node", graph({ nodes: third }), "nodes[2]", /object/],
    ["an edge", graph({ edges: [link(), "x"] }), "edges[1]", /object/],
    ["a parameter", graph({ parameters: [null] }), "parameters[0]", /object/],
    ["a document", graph({ documents: [1] }), "documents[0]", /object/],
  ]);
});

describe("a wrong type", () => {
  report([
    ["of start", graph({ start: 3 }), "graph", "`start`"],
    ["of nodes", graph({ nodes: {} }), "graph", "`nodes`"],
    [
      "of a limit",
      graph({ limits: { hours: "1" } }),
      "graph",
      "`limits.hours`",
    ],
    ["of max_runs", inNode(node({ max_runs: "3" })), "node a", "`max_runs`"],
    ["of outcomes", inNode(node({ outcomes: "done" })), "node a", "`outcomes`"],
    [
      "of a field in for_each",
      inNode(node({ for_each: { over: ref, at_once: "2" } })),
      "node a",
      "`for_each.at_once`",
    ],
    ["of multiple", inNode(human({ multiple: "yes" })), "node h", "`multiple`"],
    [
      "of an input's optional",
      inNode(node({ inputs: [{ node: "a", output: "x", optional: 1 }] })),
      "node a",
      entry("inputs", "optional"),
    ],
    ["of a node id", inNode(node({ id: 7 })), "nodes[0]", "`id`"],
    ["of max_times", inEdge({ max_times: "2" }), EDGE, "`max_times`"],
    ["of else", inEdge({ else: "yes" }), EDGE, "`else`"],
    [
      "of an edge's to",
      graph({ edges: [link({ to: 1 })] }),
      "edges[0]",
      "`to`",
    ],
    ["of required", inParam({ required: "no" }), "parameter p", "`required`"],
    [
      "of a document's text",
      graph({ documents: [{ name: "d", text: 3 }] }),
      "documents[0]",
      "`text`",
    ],
  ]);

  it("reports of a shape's text", () => {
    const found = problemsOf(readShapeContent(shape({ when_to_use: 3 })));

    expectOne(found, "graph", ["`when_to_use`"]);
  });
});

const without = (record: object, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

const inputs = [{ node: "a", output: "x" }];
const document = { name: "d", text: "" };

type Required = [
  string,
  object,
  (made: object) => object,
  string,
  string[],
  ((key: string) => string | RegExp)?,
];

const REQUIRED: Required[] = [
  ["a graph", graph(), (g) => g, "graph", ["start", "nodes", "edges"]],
  [
    "an agent node",
    node(),
    inNode,
    "node a",
    ["kind", "agent", "instructions", "outcomes"],
  ],
  ["a node", node(), inNode, "nodes[0]", ["id"]],
  ["a human node", human(), inNode, "node h", ["instructions", "outcomes"]],
  ["a workflow node", flow(), inNode, "node w", ["shape", "outcomes"]],
  ["an end", ending(), inNode, "node e", ["name", "result"]],
  ["an edge", link(), inEdgeOf, "edges[0]", ["from", "to", "on"]],
  [
    "a parameter",
    param(),
    (p) => graph({ parameters: [p] }),
    "parameter p",
    ["type", "description", "required"],
  ],
  [
    "a nameless parameter",
    param(),
    (p) => graph({ parameters: [p] }),
    "parameters[0]",
    ["name"],
  ],
  [
    "a document",
    document,
    (d) => graph({ documents: [d] }),
    "documents[0]",
    ["name", "text"],
  ],
  [
    "an input",
    inputs[0] as object,
    (i) => inNode(node({ inputs: [i] })),
    "node a",
    ["node", "output"],
    (key) => entry("inputs", key),
  ],
  [
    "an output",
    { name: "x", type: "text" },
    (o) => inNode(node({ outputs: [o] })),
    "node a",
    ["name", "type"],
    (key) => entry("outputs", key),
  ],
  [
    "a for_each",
    { over: ref },
    (f) => inNode(node({ for_each: f })),
    "node a",
    ["over"],
    (key) => `\`for_each.${key}\``,
  ],
];

function inEdgeOf(edge: object) {
  return graph({ edges: [edge] });
}

describe("a missing field", () => {
  const rows = REQUIRED.flatMap(([what, made, wrap, at, keys, named]) =>
    keys.map(
      (key) =>
        [
          what,
          key,
          wrap(without(made, key)),
          at,
          named?.(key) ?? `\`${key}\``,
        ] as const,
    ),
  );

  it.each(rows)("reports %s without %s", (_, __, json, at, says) => {
    expectOne(problemsOf(readGraph(json)), at, [says]);
  });

  it.each(["name", "title", "description", "when_to_use", "not_for"])(
    "reports a shape without %s",
    (key) => {
      const found = problemsOf(readShapeContent(without(shape(), key)));

      expectOne(found, "graph", [`\`${key}\``]);
    },
  );
});

describe("an unknown field", () => {
  report([
    [
      "in a graph",
      graph({ paramters: [] }),
      "graph",
      /paramters/,
      /parameters/,
    ],
    [
      "maxRuns on a node",
      inNode(node({ maxRuns: 1 })),
      "node a",
      /maxRuns/,
      /max_runs/,
    ],
    ["maxTimes", inEdge({ maxTimes: 1 }), EDGE, /maxTimes/, /max_times/],
    ["max_time", inEdge({ max_time: 1 }), EDGE, /max_time\b/, /max_times/],
    [
      "in for_each",
      inNode(node({ for_each: { over: ref, atOnce: 2 } })),
      "node a",
      /atOnce/,
      /at_once/,
    ],
    [
      "in context",
      inNode(node({ context: { same_as: "b", sameAs: "b" } })),
      "node a",
      /sameAs/,
      /same_as/,
    ],
    [
      "in a parameter",
      inParam({ defaults: 1 }),
      "parameter p",
      /defaults/,
      /`default`/,
    ],
    [
      "in an input",
      inNode(node({ inputs: [{ ...inputs[0], optionnal: true }] })),
      "node a",
      /optionnal/,
      /optional/,
    ],
    [
      "in an output",
      inNode(node({ outputs: [{ name: "x", type: "text", typ: "text" }] })),
      "node a",
      /typ\b/,
    ],
    [
      "in the limits",
      graph({ limits: { max_execution: 1 } }),
      "graph",
      /max_execution\b/,
      /max_executions/,
    ],
    [
      "in a document",
      graph({ documents: [{ ...document, txt: "" }] }),
      "documents[0]",
      /txt/,
    ],
    [
      "in a comparison",
      inWhen({ op: "eq", ref, value: 1, valu: 1 }),
      EDGE,
      /valu\b/,
    ],
    ["far from any", inEdge({ zzzzzz: 1 }), EDGE, /zzzzzz/],
    ["called constructor", inEdge({ constructor: 1 }), EDGE, /constructor/],
    ["called toString", inNode(node({ toString: 1 })), "node a", /toString/],
    [
      "called __proto__",
      JSON.parse('{"start":"a","nodes":[],"edges":[],"__proto__":{}}'),
      "graph",
      /__proto__/,
    ],
  ]);

  it.each(["scope", "origin", "lifetime", "status", "version", "maker"])(
    "reports %s in a shape",
    (key) => {
      const found = problemsOf(readShapeContent(shape({ [key]: "x" })));

      expectOne(found, "graph", [key]);
    },
  );
});

describe("a field of another kind of node", () => {
  report([
    [
      "multiple on an agent",
      inNode(node({ multiple: true })),
      "node a",
      /multiple/,
      /human/,
    ],
    [
      "context on a human",
      inNode(human({ context: "fresh" })),
      "node h",
      /context/,
      /agent/,
    ],
    [
      "with on an agent",
      inNode(node({ with: {} })),
      "node a",
      /with/,
      /workflow/,
    ],
    [
      "result on an agent",
      inNode(node({ result: "success" })),
      "node a",
      /result/,
      /\bend\b/,
    ],
    [
      "acceptance on a workflow",
      inNode(flow({ acceptance: "" })),
      "node w",
      /acceptance/,
      /agent/,
    ],
    [
      "shape on an end",
      inNode(ending({ shape: "s" })),
      "node e",
      /shape/,
      /workflow/,
    ],
  ]);
});

describe("a bad value of a set", () => {
  report([
    [
      "kind",
      inNode(node({ kind: "robot" })),
      "node a",
      "`kind`",
      /agent/,
      /human/,
      /workflow/,
      /end/,
    ],
    ["join", inNode(node({ join: "most" })), "node a", "`join`", /all/, /some/],
    ["tags", inNode(node({ tags: ["reads"] })), "node a", /`tags/, /writes/],
    [
      "result",
      inNode(ending({ result: "ok" })),
      "node e",
      "`result`",
      /success/,
      /stopped/,
    ],
    [
      "a parameter's type",
      inParam({ type: "string" }),
      "parameter p",
      "`type`",
      /text/,
      /json/,
    ],
    [
      "rounds",
      inNode(node({ inputs: [{ ...inputs[0], rounds: "first" }] })),
      "node a",
      entry("inputs", "rounds"),
      /last/,
    ],
    [
      "policies",
      graph({ policies: ["x"] }),
      "graph",
      /`policies/,
      /check_writes/,
    ],
    [
      "effort",
      inNode(node({ effort: "huge" })),
      "node a",
      "`effort",
      /low/,
      /high/,
      /parameter/,
    ],
  ]);
});

describe("a union", () => {
  const over = (value: unknown) => inNode(node({ for_each: { over: value } }));
  const eq = { op: "eq", ref, value: 1 };
  report([
    [
      "a condition of no form",
      inWhen({}),
      EDGE,
      /`when/,
      /all/,
      /any/,
      /not/,
      /\bop\b/,
    ],
    [
      "an unknown op",
      inWhen({ ...eq, op: "like" }),
      EDGE,
      /`when\.op`/,
      /eq/,
      /empty/,
    ],
    ["a missing value", inWhen({ op: "eq", ref }), EDGE, "`when.value`"],
    [
      "gt with a text",
      inWhen({ op: "gt", ref, value: "x" }),
      EDGE,
      "`when.value`",
      /number/,
    ],
    [
      "in without a list",
      inWhen({ op: "in", ref, value: 1 }),
      EDGE,
      "`when.value`",
      /list|array/,
    ],
    ["all without a list", inWhen({ all: {} }), EDGE, "`when.all`"],
    ["a nested not", inWhen({ not: { op: "empty" } }), EDGE, "`when.not.ref`"],
    [
      "a deep error",
      inWhen({ all: [{ ...eq, ref: { parameter: 1 } }] }),
      EDGE,
      /`when\.all(\.0|\[0\])\.ref\.parameter`/,
    ],
    [
      "a condition's ref",
      inWhen({ ...eq, ref: "p" }),
      EDGE,
      "`when.ref`",
      /parameter/,
      /node/,
      /output/,
    ],
    [
      "an item as a condition's ref",
      inWhen({ ...eq, ref: { item: true } }),
      EDGE,
      /`when\.ref/,
      /parameter/,
    ],
    [
      "over as a text",
      over("p"),
      "node a",
      "`for_each.over`",
      /parameter/,
      /node/,
    ],
    [
      "an item as over",
      over({ item: true }),
      "node a",
      /`for_each\.over/,
      /parameter/,
    ],
    [
      "agent as a number",
      inNode(node({ agent: 3 })),
      "node a",
      "`agent`",
      /list/,
      /parameter/,
    ],
    [
      "context as another text",
      inNode(node({ context: "old" })),
      "node a",
      "`context`",
      /fresh/,
      /same_as/,
    ],
    [
      "same_as as a number",
      inNode(node({ context: { same_as: 3 } })),
      "node a",
      "`context.same_as`",
    ],
    [
      "effort with a parameter that is no text",
      inNode(node({ effort: { parameter: 3 } })),
      "node a",
      "`effort.parameter`",
    ],
  ]);
});

describe("a value that JSON has not", () => {
  const fallback = (value: unknown) => inParam({ default: value });
  report([
    ["NaN", fallback(Number.NaN), "parameter p", /`default/],
    ["Infinity", fallback([Infinity]), "parameter p", /`default/],
    ["undefined in a list", fallback([undefined]), "parameter p", /`default/],
    [
      "undefined in an object",
      fallback({ a: undefined }),
      "parameter p",
      /`default/,
    ],
    ["a function", fallback(() => 1), "parameter p", /`default/],
    [
      "NaN in allowed",
      inParam({ allowed: [Number.NaN] }),
      "parameter p",
      /`allowed/,
    ],
    [
      "NaN in with",
      inNode(flow({ with: { p: Number.NaN } })),
      "node w",
      /`with/,
    ],
  ]);
});

describe("several problems", () => {
  it("reports every one at once", () => {
    const json = shape({
      title: undefined,
      extra: 1,
      start: 3,
      nodes: [node({ max_runs: "1", outcome: [] }), human({ id: undefined })],
      edges: [link({ maxTimes: 1 })],
      parameters: [param({ type: "x" })],
      documents: [{ name: "d" }],
    });

    const found = problemsOf(readShapeContent(json));

    expect(found.map((p) => p.at).sort()).toEqual(
      [
        "graph", // title
        "graph", // extra
        "graph", // start
        "node a", // max_runs
        "node a", // outcome
        "nodes[1]",
        EDGE,
        "parameter p",
        "documents[0]",
      ].sort(),
    );
  });
});

describe("what checkGraph checks", () => {
  it("is not checked when reading", () => {
    const json = {
      start: "ghost",
      nodes: [
        node({
          id: "a b",
          max_runs: 99,
          outcomes: [],
          for_each: { over: { parameter: "none" }, max: 500, at_once: 99 },
        }),
      ],
      edges: [{ from: "x", to: "y", on: "nope", max_times: 99 }],
    };

    expect(readValue(readGraph(json)).start).toBe("ghost");
  });
});
