import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphParameter,
  OWNER,
  type WorkflowNode,
} from "../../../src/features/workflows/domain/model/graph.ts";
import type {
  KnownParts,
  KnownShape,
} from "../../../src/features/workflows/domain/model/graph-check.ts";
import { finishNode } from "../../../src/features/workflows/domain/model/run-finish.ts";
import { nestedParameters } from "../../../src/features/workflows/domain/model/run-parameters.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { startValues } from "../../../src/features/workflows/domain/model/run-values.ts";

const parameter = (
  name: string,
  rest: Partial<GraphParameter> = {},
): GraphParameter => ({
  name,
  type: "text",
  description: "",
  required: false,
  ...rest,
});

const graph = (...parameters: GraphParameter[]): Graph => ({
  start: "a",
  nodes: [
    {
      id: "a",
      kind: "agent",
      agent: OWNER,
      instructions: "",
      outcomes: ["done"],
      outputs: [{ name: "v", type: "text" }],
    },
  ],
  edges: [],
  parameters,
});

const refused = (
  g: Graph,
  values: Parameters<typeof startValues>[1],
  shapes: KnownParts["shapes"] = {},
) =>
  startValues(g, values, shapes)
    .problems.map((p) => p.at)
    .sort();

const required = parameter("repo", { required: true });
const sized = parameter("size", { type: "number" });
const moded = parameter("mode", { allowed: ["fast", "slow"] });

describe("startValues", () => {
  it("refuses a name that the graph does not declare", () => {
    expect(refused(graph(), { other: "x" })).toEqual(["parameter other"]);
  });

  it("refuses a required parameter that is missing and has no default", () => {
    expect(refused(graph(required), {})).toEqual(["parameter repo"]);
  });

  it("refuses a value of the wrong type", () => {
    expect(refused(graph(sized), { size: "3" })).toEqual(["parameter size"]);
  });

  it("refuses a value that is not among the allowed ones", () => {
    expect(refused(graph(moded), { mode: "other" })).toEqual([
      "parameter mode",
    ]);
  });

  it("names all problems at once", () => {
    const g = graph(required, sized, moded);
    expect(refused(g, { size: "3", mode: "other", other: "x" })).toEqual([
      "parameter mode",
      "parameter other",
      "parameter repo",
      "parameter size",
    ]);
  });

  const files = parameter("files", {
    type: "list",
    description: "The files to compare",
    minItems: 2,
  });

  it("refuses a list shorter than min_items and says what to give", () => {
    const found = startValues(graph(files), { files: ["a"] }, {});
    expect(found.problems.map((p) => p.at)).toEqual(["parameter files"]);
    const text = `${found.problems[0]?.at} ${found.problems[0]?.problem}`;
    expect(text).toContain("at least 2");
    expect(text).toContain("files");
    expect(text).toContain("The files to compare");
  });

  it("takes enough items, or no value of an optional list, for min_items", () => {
    expect(refused(graph(files), { files: ["a", "b"] })).toEqual([]);
    expect(refused(graph(files), {})).toEqual([]);
  });

  it("gives the given values and fills in the defaults", () => {
    const g = graph(
      required,
      sized,
      parameter("mode", { default: "fast" }),
      parameter("depth", { type: "number", default: 1 }),
      parameter("note"),
    );
    const found = startValues(g, { repo: "web", depth: 2 }, {});
    expect(found.problems).toEqual([]);
    expect(found.values).toStrictEqual({
      repo: "web",
      mode: "fast",
      depth: 2,
    });
  });

  it("takes a required parameter that is absent but has a default", () => {
    const g = graph(parameter("repo", { required: true, default: "web" }));
    expect(startValues(g, {}, {})).toEqual({
      values: { repo: "web" },
      problems: [],
    });
  });

  it("refuses a value that is no effort for the effort of a node", () => {
    const g = graph(parameter("effort"));
    const nodes = g.nodes.map((n) => ({
      ...n,
      effort: { parameter: "effort" },
    }));
    expect(refused({ ...g, nodes }, { effort: "huge" })).toEqual([
      "parameter effort",
    ]);
  });

  it("refuses a value that is no effort for a shape's effort", () => {
    const node: WorkflowNode = {
      id: "a",
      kind: "workflow",
      shape: "sub",
      with: { level: { parameter: "effort" } },
      outcomes: ["done"],
    };
    const g = { ...graph(parameter("effort")), nodes: [node] };
    const sub: KnownShape = {
      parameters: [parameter("level")],
      ends: ["done"],
      outputs: [],
      depth: 0,
      agentParameters: [],
      effortParameters: ["level"],
    };
    expect(refused(g, { effort: "huge" }, { sub })).toEqual([
      "parameter effort",
    ]);
  });

  it("refuses an output that a nested shape does not allow", () => {
    const parent = graph();
    const run = startDue(
      finishNode(startDue(startRun(parent, {})).run, "a", "done", {
        v: "other",
      }),
    ).run;
    const node: WorkflowNode = {
      id: "c",
      kind: "workflow",
      shape: "sub",
      with: { mode: { node: "a", output: "v" } },
      outcomes: ["done"],
    };
    const { values } = nestedParameters(run, node);
    expect(refused(graph(moded), values)).toEqual(["parameter mode"]);
  });
});
