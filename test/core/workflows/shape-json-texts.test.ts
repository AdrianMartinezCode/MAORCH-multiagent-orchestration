import { describe, expect, it } from "vitest";
import {
  readGraph,
  writeGraph,
} from "../../../src/features/workflows/adapters/out/json/shape-json.mapper.ts";
import { problemsOf } from "./support/shape-json.ts";

const node = {
  id: "build",
  kind: "agent",
  agent: "builder",
  instructions: "",
  outcomes: ["done"],
};

const texts = (graph: object) =>
  problemsOf(readGraph({ start: "build", nodes: [], edges: [], ...graph })).map(
    (p) => `${p.at}: ${p.problem}`,
  );

describe("the problem texts", () => {
  it("say what is wrong, then what to do", () => {
    const edge = { from: "build", to: "done", on: "done" };

    expect([
      ...texts({ edges: [{ ...edge, maxTimes: 2 }] }),
      ...texts({ nodes: [{ ...node, multiple: true }] }),
      ...texts({ nodes: [{ ...node, outcomes: "done" }] }),
      ...texts({ nodes: [{ ...node, context: "old" }] }),
      ...texts({ edges: [{ ...edge, when: { op: "empty", ref: {} } }] }),
    ]).toMatchInlineSnapshot(`
      [
        "build -done-> done: \`maxTimes\` is not a field of an edge; use \`max_times\`.",
        "node build: \`multiple\` is not a field of an agent node; only a node of kind \`human\` has it. Remove it.",
        "node build: \`outcomes\` must be a list, not a text; write a list.",
        "node build: \`context\` must be "fresh" or {"same_as": node id}; rewrite it.",
        "build -done-> done: \`when.ref\` must be {"parameter": name} or {"node": id, "output": name}; rewrite it.",
      ]
    `);
  });
});

describe("an output reference in with", () => {
  it("is written in the order of the fields, and data as it is", () => {
    const flow = {
      id: "w",
      kind: "workflow" as const,
      shape: "sub",
      outcomes: ["done"],
      with: {
        ref: { output: "x", node: "a" },
        data: { output: "x", node: "a", more: 1 },
      },
    };

    const written = writeGraph({ start: "w", nodes: [flow], edges: [] });

    expect(JSON.stringify(written)).toContain(
      '"with":{"ref":{"node":"a","output":"x"},"data":{"output":"x","node":"a","more":1}}',
    );
  });
});
