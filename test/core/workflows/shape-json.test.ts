import { describe, expect, it } from "vitest";
import {
  readGraph,
  readShapeContent,
  type ShapeContent,
  shapeJsonSchema,
  writeGraph,
  writeShapeContent,
} from "../../../src/features/workflows/adapters/out/json/shape-json.mapper.ts";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";
import { devChange, known, verifyChange } from "./support/graphs.ts";
import { problemsOf, readValue } from "./support/shape-json.ts";

const base = { start: "a", nodes: [], edges: [] };

/** Data keeps its keys, however they look. */
const data = { maxTimes: 1, for_each: [null, true, { atOnce: "x" }] };

const ref = { parameter: "p" };
const out = { node: "a", output: "x" };

type Row = [string, Partial<Graph>, Record<string, unknown>];

const ROWS: Row[] = [
  [
    "an agent node with every field",
    {
      nodes: [
        {
          id: "a",
          kind: "agent",
          join: "all",
          maxRuns: 3,
          tags: ["writes", "checks"],
          agent: "builder",
          instructions: "Do it.",
          inputs: [
            { ...out, optional: true, rounds: "all" },
            { ...out, optional: false, rounds: "last" },
          ],
          outcomes: ["done", "again"],
          outputs: [
            { name: "t", type: "text" },
            { name: "n", type: "number" },
            { name: "b", type: "boolean" },
            { name: "l", type: "list" },
            { name: "j", type: "json" },
          ],
          acceptance: "It works.",
          context: { sameAs: "b" },
          forEach: { over: out, max: 5, atOnce: 2, allowFailedItems: true },
          retry: 1,
          budgetUsd: 1.5,
          timeout: 10,
          effort: "high",
          documents: ["style"],
        },
      ],
    },
    {
      nodes: [
        {
          id: "a",
          kind: "agent",
          join: "all",
          max_runs: 3,
          tags: ["writes", "checks"],
          agent: "builder",
          instructions: "Do it.",
          inputs: [
            { ...out, optional: true, rounds: "all" },
            { ...out, optional: false, rounds: "last" },
          ],
          outcomes: ["done", "again"],
          outputs: [
            { name: "t", type: "text" },
            { name: "n", type: "number" },
            { name: "b", type: "boolean" },
            { name: "l", type: "list" },
            { name: "j", type: "json" },
          ],
          acceptance: "It works.",
          context: { same_as: "b" },
          for_each: {
            over: out,
            max: 5,
            at_once: 2,
            allow_failed_items: true,
          },
          retry: 1,
          budget_usd: 1.5,
          timeout: 10,
          effort: "high",
          documents: ["style"],
        },
      ],
    },
  ],
  [
    "an agent chosen from a list, with a fresh context",
    {
      nodes: [
        {
          id: "a",
          kind: "agent",
          agent: ["builder", "dev"],
          instructions: "",
          outcomes: ["done"],
          context: "fresh",
          effort: ref,
          forEach: { over: ref, allowFailedItems: false },
        },
      ],
    },
    {
      nodes: [
        {
          id: "a",
          kind: "agent",
          agent: ["builder", "dev"],
          instructions: "",
          outcomes: ["done"],
          context: "fresh",
          effort: ref,
          for_each: { over: ref, allow_failed_items: false },
        },
      ],
    },
  ],
  ...((): Row[] => {
    const nodes = [
      {
        id: "a",
        kind: "agent",
        agent: ref,
        instructions: "",
        outcomes: [],
        inputs: [],
      },
      {
        id: "h",
        kind: "human",
        join: "some",
        tags: [],
        instructions: "Which?",
        inputs: [out],
        outcomes: ["one", "two"],
        multiple: true,
        documents: ["style"],
      },
      {
        id: "e",
        kind: "end",
        name: "left",
        result: "failed",
        outputs: [{ ...out, name: "y", optional: true, rounds: "all" }],
      },
      { id: "s", kind: "end", name: "halt", result: "stopped" },
    ] as const;
    return [
      ["a human node, ends and a parameter as agent", { nodes }, { nodes }],
    ];
  })(),
  ...((): Row[] => {
    const shared = {
      id: "w",
      kind: "workflow",
      shape: "sub",
      with: {
        text: "x",
        zero: 0,
        no: false,
        none: null,
        list: [1, ["two"]],
        data,
        parameter: ref,
        output: out,
        whole: { item: true },
        field: { item: "name" },
        moreThanParameter: { parameter: "p", extra: 1 },
        halfOutput: { node: "a" },
      },
      inputs: [out],
      outcomes: ["done"],
      outputs: [{ name: "x", type: "list" }],
      retry: 0,
      timeout: 1,
    } as const;
    return [
      [
        "a workflow node with fixed values and references in `with`",
        {
          nodes: [
            {
              ...shared,
              maxRuns: 2,
              budgetUsd: 2,
              forEach: { over: ref, atOnce: 3 },
            },
          ],
        },
        {
          nodes: [
            {
              ...shared,
              max_runs: 2,
              budget_usd: 2,
              for_each: { over: ref, at_once: 3 },
            },
          ],
        },
      ],
    ];
  })(),
  ...((): Row[] => {
    const parameters = [
      {
        name: "p",
        type: "json",
        description: "d",
        required: false,
        default: data,
        allowed: [data, null, 1, "x", false, []],
      },
      {
        name: "q",
        type: "boolean",
        description: "",
        required: true,
        default: false,
      },
      {
        name: "r",
        type: "text",
        description: "",
        required: false,
        default: null,
      },
    ] as const;
    return [["parameters", { parameters }, { parameters }]];
  })(),
  ...((): Row[] => {
    const nodes = (["caller", "human"] as const).map((asks) => ({
      id: asks,
      kind: "human" as const,
      instructions: "Ok?",
      outcomes: ["yes"],
      asks,
    }));
    return [["whom a human node asks", { nodes }, { nodes }]];
  })(),
  [
    "the min_items of a parameter",
    {
      parameters: [
        {
          name: "many",
          type: "list",
          description: "",
          required: false,
          minItems: 2,
        },
      ],
    },
    {
      parameters: [
        {
          name: "many",
          type: "list",
          description: "",
          required: false,
          min_items: 2,
        },
      ],
    },
  ],
  [
    "every field of an edge",
    {
      edges: [
        { from: "a", to: "b", on: "done", else: true, maxTimes: 2 },
        { from: "a", to: "$owner", on: "unchanged", output: "x", else: false },
      ],
    },
    {
      edges: [
        { from: "a", to: "b", on: "done", else: true, max_times: 2 },
        { from: "a", to: "$owner", on: "unchanged", output: "x", else: false },
      ],
    },
  ],
  ...((): Row[] => {
    const edges = [
      {
        from: "a",
        to: "b",
        on: "done",
        when: {
          all: [
            { op: "eq", ref, value: "x" },
            { op: "ne", ref: out, value: false },
            {
              any: [
                { op: "gt", ref, value: 1 },
                { op: "gte", ref, value: 0 },
                { op: "lt", ref, value: -1 },
                { op: "lte", ref, value: 1.5 },
              ],
            },
            { not: { op: "in", ref, value: ["x", 1, true] } },
            { not: { op: "empty", ref: out } },
          ],
        },
      },
    ] as const;
    return [["every kind of condition", { edges }, { edges }]];
  })(),
  [
    "limits, documents and policies",
    {
      limits: { maxExecutions: 9, budgetUsd: 8, hours: 2 },
      documents: [{ name: "style", text: "# Style" }],
      policies: ["check_writes"],
    },
    {
      limits: { max_executions: 9, budget_usd: 8, hours: 2 },
      documents: [{ name: "style", text: "# Style" }],
      policies: ["check_writes"],
    },
  ],
  [
    "empty optional lists and objects",
    { parameters: [], documents: [], policies: [], limits: {} },
    { parameters: [], documents: [], policies: [], limits: {} },
  ],
];

/** One graph with what every row has. */
function together(parts: readonly object[]): Record<string, unknown> {
  const all: Record<string, unknown> = { ...base };
  for (const part of parts) {
    for (const [key, value] of Object.entries(part)) {
      const before = all[key];
      all[key] =
        Array.isArray(before) && Array.isArray(value)
          ? [...before, ...value]
          : typeof value === "object" && !Array.isArray(value)
            ? { ...(before as object), ...value }
            : value;
    }
  }
  return all;
}

const everything = together(ROWS.map((r) => r[1])) as Graph;
const everythingJson = together(ROWS.map((r) => r[2]));

const texts = {
  name: "my-shape",
  title: "My shape",
  description: "Does a thing.",
};
const content: ShapeContent = {
  ...texts,
  whenToUse: "Often.",
  notFor: "Never.",
  graph: everything,
};
const contentJson = {
  ...texts,
  when_to_use: "Often.",
  not_for: "Never.",
  ...everythingJson,
};

/** The keys of every object backwards, but for those of data. */
function reversed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reversed);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, v]) => [
        key,
        ["default", "allowed", "with"].includes(key) ? v : reversed(v),
      ]),
  );
}

describe("readGraph and writeGraph", () => {
  it.each(ROWS)("reads and writes %s", (_, part, json) => {
    const graph = { ...base, ...part } as Graph;
    const document = { ...base, ...json };

    expect(readValue(readGraph(document))).toStrictEqual(graph);
    expect(writeGraph(graph)).toStrictEqual(document);
  });

  it("writes fields in the same order whatever the order of the input", () => {
    const expected = JSON.stringify(writeGraph(everything));

    expect(JSON.stringify(writeGraph(reversed(everything) as Graph))).toBe(
      expected,
    );
    const read = readValue(readGraph(reversed(everythingJson)));
    expect(JSON.stringify(writeGraph(read))).toBe(expected);
  });

  it("reads and writes names that objects already have", () => {
    const names = ["__proto__", "constructor", "toString"];
    // Parsed, so that `__proto__` is an own key.
    const json = JSON.parse(`{
      "start": "w",
      "parameters": [${names.map((n) => `{"name":"${n}","type":"json","description":"","required":false,"default":{"__proto__":{"polluted":true}}}`)}],
      "nodes": [{
        "id": "w", "kind": "workflow", "shape": "sub", "outcomes": ["done"],
        "outputs": [${names.map((n) => `{"name":"${n}","type":"text"}`)}],
        "with": {
          "__proto__": {"parameter": "__proto__"},
          "constructor": {"__proto__": {"polluted": true}},
          "toString": 1
        }
      }],
      "edges": []
    }`);

    const graph = readValue(readGraph(json));
    const written = writeGraph(graph);

    const node = graph.nodes[0];
    expect(Object.keys((node?.kind === "workflow" && node.with) || {})).toEqual(
      names,
    );
    expect(JSON.parse(JSON.stringify(written))).toEqual(json);
    expect(JSON.stringify(written).match(/"__proto__"/g)).toHaveLength(
      JSON.stringify(json).match(/"__proto__"/g)?.length ?? 0,
    );
    expect({}).not.toHaveProperty("polluted");
  });
});

describe("readGraph of `asks`", () => {
  it("refuses another value than caller or human", () => {
    const node = {
      id: "a",
      kind: "human",
      instructions: "Ok?",
      outcomes: ["yes"],
    };
    const read = (asks: string) =>
      readGraph({ ...base, nodes: [{ ...node, asks }] });

    readValue(read("human"));
    expect(problemsOf(read("owner"))).not.toEqual([]);
  });
});

describe("readShapeContent and writeShapeContent", () => {
  it("reads and writes a shape, flat and in snake_case", () => {
    expect(readValue(readShapeContent(contentJson))).toStrictEqual(content);
    expect(writeShapeContent(content)).toStrictEqual(contentJson);
  });

  it("writes only the content of something that has more fields", () => {
    const shape = { ...content, id: "s1", scope: "global", version: 2 };

    expect(writeShapeContent(shape)).toStrictEqual(contentJson);
  });
});

const request = {
  name: "request",
  type: "text",
  description: "The change to make",
  required: true,
};
const agentNode = (
  id: string,
  agent: string,
  instructions: string,
  extra: object,
) => ({ id, kind: "agent", agent, instructions, ...extra });
const endNode = (id: string, name = id, result = "success") => ({
  id,
  kind: "end",
  name,
  result,
});
const link = (from: string, to: string, on: string, max_times?: number) => ({
  from,
  to,
  on,
  ...(max_times === undefined ? {} : { max_times }),
});
const from = (node: string, output: string) => ({ node, output });
const text = (name: string) => [{ name, type: "text" }];
const findings = [{ name: "findings", type: "list" }];

const devChangeJson = {
  start: "spec",
  policies: ["check_writes"],
  parameters: [request],
  nodes: [
    agentNode("spec", "architect", "Write the spec of: {{request}}", {
      inputs: [{ ...from("approve", "text"), optional: true }],
      outcomes: ["done"],
      outputs: text("spec"),
    }),
    {
      id: "approve",
      kind: "human",
      instructions: "Build this spec?",
      inputs: [from("spec", "spec")],
      outcomes: ["approve", "change"],
    },
    agentNode("build", "builder", "Build the spec.", {
      inputs: [from("spec", "spec")],
      outcomes: ["done"],
      outputs: text("branch"),
      tags: ["writes"],
    }),
    agentNode("review", "reviewer", "Check the branch against the spec.", {
      inputs: [
        from("spec", "spec"),
        from("build", "branch"),
        { ...from("fix", "report"), optional: true },
      ],
      outcomes: ["pass", "findings"],
      outputs: findings,
      tags: ["checks"],
    }),
    agentNode("fix", "builder", "Fix only these findings.", {
      inputs: [from("build", "branch"), from("review", "findings")],
      outcomes: ["done"],
      outputs: text("report"),
      tags: ["writes"],
    }),
    endNode("done"),
    endNode("left", "findings_left"),
  ],
  edges: [
    link("spec", "approve", "done"),
    link("approve", "build", "approve"),
    link("approve", "spec", "change", 3),
    link("approve", "$owner", "exhausted"),
    link("build", "review", "done"),
    link("review", "done", "pass"),
    link("review", "fix", "findings", 1),
    link("review", "left", "exhausted"),
    link("fix", "review", "done"),
  ],
};

const check = (id: string, agent: string, instructions: string) =>
  agentNode(id, agent, instructions, {
    inputs: [from("make", "branch")],
    outcomes: ["pass", "fail"],
    outputs: findings,
    tags: ["checks"],
  });

const verifyChangeJson = {
  start: "make",
  policies: ["check_writes"],
  limits: { budget_usd: 8 },
  parameters: [
    request,
    { ...request, name: "criteria", description: "What done looks like" },
  ],
  nodes: [
    agentNode("make", "builder", "{{request}} Criteria: {{criteria}}", {
      inputs: [{ ...from("judge", "findings"), optional: true }],
      outcomes: ["done"],
      outputs: text("branch"),
      tags: ["writes"],
    }),
    check("run-checks", "verifier", "Run the checks. Criteria: {{criteria}}"),
    check("review", "reviewer", "Judge the diff. Criteria: {{criteria}}"),
    agentNode("judge", "$owner", "Pass only when both verdicts pass.", {
      join: "all",
      inputs: [from("run-checks", "findings"), from("review", "findings")],
      outcomes: ["pass", "fail"],
      outputs: findings,
    }),
    {
      id: "limit",
      kind: "human",
      instructions: "Three iterations did not pass. Accept it as it is?",
      inputs: [from("judge", "findings")],
      outcomes: ["accept", "stop"],
    },
    endNode("passed"),
    endNode("accepted"),
    endNode("stopped", "stopped", "stopped"),
  ],
  edges: [
    link("make", "run-checks", "done"),
    link("make", "review", "done"),
    link("run-checks", "judge", "pass"),
    link("run-checks", "judge", "fail"),
    link("review", "judge", "pass"),
    link("review", "judge", "fail"),
    link("judge", "passed", "pass"),
    link("judge", "make", "fail", 2),
    link("judge", "limit", "exhausted"),
    link("limit", "accepted", "accept"),
    link("limit", "stopped", "stop"),
  ],
};

describe("the default graphs written as JSON", () => {
  it.each([
    ["dev-change", devChangeJson, devChange],
    ["verify-change", verifyChangeJson, verifyChange],
  ] as const)("reads %s as a graph that checks", (_, json, expected) => {
    const graph = readValue(readGraph(json));

    expect(graph).toStrictEqual(expected);
    expect(checkGraph(graph, known)).toEqual([]);
  });
});

describe("shapeJsonSchema", () => {
  it("is a plain object of JSON that lists the snake_case fields", () => {
    const schema = shapeJsonSchema();
    const json = JSON.stringify(schema);

    expect(Object.getPrototypeOf(schema)).toBe(Object.prototype);
    expect(JSON.parse(json)).toEqual(schema);
    expect(json).toContain('"max_times"');
    expect(json).toContain('"when_to_use"');
  });
});
