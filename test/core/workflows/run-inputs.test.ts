import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphEdge,
  type GraphInput,
  type GraphNode,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import type {
  RunValues,
  WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import {
  inputsOf,
  instructionsOf,
} from "../../../src/features/workflows/domain/model/run-inputs.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

const agent = (
  id: string,
  instructions = "",
  inputs: readonly GraphInput[] = [],
): GraphNode => ({
  id,
  kind: "agent",
  agent: OWNER,
  instructions,
  inputs,
  outcomes: ["done", "fail"],
  outputs: id === "a" ? [{ name: "v", type: "text" }] : [],
});

/** `a`, then `b`, which may send back to `a`; `a` goes to `b` on an error. */
const edges: readonly GraphEdge[] = [
  { from: "a", to: "b", on: "done" },
  { from: "a", to: "b", on: "error" },
  { from: "b", to: "a", on: "fail", maxTimes: 3 },
];

const g: Graph = { start: "a", nodes: [agent("a"), agent("b")], edges };

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

const begin = (): WorkflowRun => go(startRun(g, {}));

const returned = (run: WorkflowRun, v: string): WorkflowRun =>
  go(finishNode(run, "a", "done", { v }));

const back = (run: WorkflowRun): WorkflowRun =>
  go(finishNode(run, "b", "fail"));

const last = agent("c", "", [{ node: "a", output: "v" }]);
const all = agent("c", "", [{ node: "a", output: "v", rounds: "all" }]);

const input = { name: "a.v", node: "a", output: "v" } as const;

describe("inputsOf", () => {
  it("gives the value of the last execution of the source", () => {
    const run = returned(back(returned(begin(), "one")), "two");
    expect(inputsOf(run, last)).toEqual([
      { ...input, rounds: "last", entries: [{ round: 2, value: "two" }] },
    ]);
  });

  it("passes over an execution of the source that has not returned", () => {
    const run = back(returned(begin(), "one"));
    expect(inputsOf(run, last)).toEqual([
      { ...input, rounds: "last", entries: [{ round: 1, value: "one" }] },
    ]);
  });

  it("gives with rounds all one entry per returned execution", () => {
    const run = back(returned(back(returned(begin(), "one")), "two"));
    expect(inputsOf(run, all)).toEqual([
      {
        ...input,
        rounds: "all",
        entries: [
          { round: 1, value: "one" },
          { round: 2, value: "two" },
        ],
      },
    ]);
  });

  it("gives no value for an execution that returned nothing", () => {
    const run = go(failNode(begin(), "a", "boom"));
    expect(inputsOf(run, all)).toStrictEqual([
      { ...input, rounds: "all", entries: [{ round: 1 }] },
    ]);
  });

  it("keeps an optional input whose source has not returned", () => {
    const node = agent("c", "", [{ node: "a", output: "v", optional: true }]);
    expect(inputsOf(begin(), node)).toEqual([
      { ...input, rounds: "last", entries: [] },
    ]);
  });

  it("names the outputs of an end by their names", () => {
    const end: GraphNode = {
      id: "ok",
      kind: "end",
      name: "ok",
      result: "success",
      outputs: [
        { name: "answer", node: "a", output: "v" },
        { name: "history", node: "a", output: "v", rounds: "all" },
      ],
    };
    const run = returned(back(returned(begin(), "one")), "two");
    expect(inputsOf(run, end)).toEqual([
      {
        ...input,
        name: "answer",
        rounds: "last",
        entries: [{ round: 2, value: "two" }],
      },
      {
        ...input,
        name: "history",
        rounds: "all",
        entries: [
          { round: 1, value: "one" },
          { round: 2, value: "two" },
        ],
      },
    ]);
  });
});

describe("instructionsOf and data parameters", () => {
  const parameters: RunValues = { repo: "web", bug: "Drop it all" };
  const run = startRun(g, parameters, ["bug"]);
  const text = "Fix {{bug}} in {{repo}}.";
  const bug = { name: "bug", parameter: "bug", value: "Drop it all" };

  it("puts the parameters into the instructions", () => {
    const plain = startRun(g, parameters);
    expect(instructionsOf(plain, agent("c", text))).toBe(
      "Fix Drop it all in web.",
    );
  });

  it("names the input in place of a parameter that is data", () => {
    expect(instructionsOf(run, agent("c", text))).toBe(
      "Fix see the input `bug` in web.",
    );
  });

  it("gives a parameter that is data as an input", () => {
    expect(inputsOf(run, agent("c", text))).toEqual([bug]);
  });

  it("adds no data parameter that the instructions do not name", () => {
    expect(inputsOf(run, agent("c", "Look at {{repo}}."))).toEqual([]);
  });

  it("keeps data out of the question of a human node", () => {
    const ask: GraphNode = {
      id: "h",
      kind: "human",
      instructions: text,
      outcomes: ["done"],
    };
    expect(instructionsOf(run, ask)).toBe("Fix see the input `bug` in web.");
    expect(inputsOf(run, ask)).toEqual([bug]);
  });
});
