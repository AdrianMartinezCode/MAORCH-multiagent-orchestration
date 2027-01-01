import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphValue,
  OWNER,
  type WithValue,
  type WorkflowNode,
} from "../../../src/features/workflows/domain/model/graph.ts";
import type { WorkflowRun } from "../../../src/features/workflows/domain/model/run.ts";
import { finishNode } from "../../../src/features/workflows/domain/model/run-finish.ts";
import { nestedParameters } from "../../../src/features/workflows/domain/model/run-parameters.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

/** `a`, which may go round to itself. */
const g: Graph = {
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
  edges: [{ from: "a", to: "a", on: "done", maxTimes: 3 }],
};

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

const returned = (run: WorkflowRun, v: string): WorkflowRun =>
  go(finishNode(run, "a", "done", { v }));

const fresh = (): WorkflowRun =>
  go(startRun(g, { repo: "web", bug: "crash" }, ["bug"]));

const nested = (given: Record<string, WithValue>): WorkflowNode => ({
  id: "w",
  kind: "workflow",
  shape: "inner",
  outcomes: ["done"],
  with: given,
});

const take = (
  given: Record<string, WithValue>,
  run = fresh(),
  item?: GraphValue,
) => nestedParameters(run, nested(given), item);

describe("nestedParameters", () => {
  it("passes a fixed value as it is", () => {
    expect(take({ mode: "fast", tries: 2 })).toEqual({
      values: { mode: "fast", tries: 2 },
      data: [],
    });
  });

  it("passes a parameter of the run, which is not data", () => {
    expect(take({ where: { parameter: "repo" } })).toEqual({
      values: { where: "web" },
      data: [],
    });
  });

  it("keeps as data a parameter of the run that is data", () => {
    expect(take({ what: { parameter: "bug" } })).toEqual({
      values: { what: "crash" },
      data: ["what"],
    });
  });

  it("passes the output of the last returned execution as data", () => {
    const run = returned(returned(fresh(), "one"), "two");
    expect(take({ found: { node: "a", output: "v" } }, run)).toEqual({
      values: { found: "two" },
      data: ["found"],
    });
  });

  it("passes the whole item as data", () => {
    expect(take({ it: { item: true } }, fresh(), "x")).toEqual({
      values: { it: "x" },
      data: ["it"],
    });
  });

  it("passes one field of the item as data", () => {
    const item = { path: "src", size: 3 };
    expect(take({ it: { item: "path" } }, fresh(), item)).toEqual({
      values: { it: "src" },
      data: ["it"],
    });
  });

  it("leaves out a reference that has no value", () => {
    const given = {
      none: { parameter: "missing" },
      early: { node: "a", output: "v" },
      whole: { item: true },
      field: { item: "path" },
    } as const;
    expect(take(given)).toEqual({ values: {}, data: [] });
  });

  it("takes an object with other or extra keys as a fixed value", () => {
    const given = {
      other: { name: "repo" },
      extra: { parameter: "repo", also: 1 },
    };
    expect(take(given)).toEqual({ values: given, data: [] });
  });

  it("keeps data as data when it is passed on again", () => {
    const first = take({ what: { parameter: "bug" } });
    const inner = startRun(g, first.values, first.data);
    expect(take({ again: { parameter: "what" } }, inner)).toEqual({
      values: { again: "crash" },
      data: ["again"],
    });
  });
});
