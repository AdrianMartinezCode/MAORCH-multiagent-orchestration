import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphParameter,
  OWNER,
  type WorkflowNode,
} from "../../../src/features/workflows/domain/model/graph.ts";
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

const refused = (g: Graph, values: Parameters<typeof startValues>[1]) =>
  startValues(g, values)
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

  it("gives the given values and fills in the defaults", () => {
    const g = graph(
      required,
      sized,
      parameter("mode", { default: "fast" }),
      parameter("depth", { type: "number", default: 1 }),
      parameter("note"),
    );
    const found = startValues(g, { repo: "web", depth: 2 });
    expect(found.problems).toEqual([]);
    expect(found.values).toStrictEqual({
      repo: "web",
      mode: "fast",
      depth: 2,
    });
  });

  it("takes a required parameter that is absent but has a default", () => {
    const g = graph(parameter("repo", { required: true, default: "web" }));
    expect(startValues(g, {})).toEqual({
      values: { repo: "web" },
      problems: [],
    });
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
