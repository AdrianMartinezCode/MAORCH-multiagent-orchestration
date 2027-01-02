import { describe, expect, it } from "vitest";
import {
  type AgentNode,
  type Graph,
  type GraphEdge,
  type GraphInput,
  type GraphNode,
  OWNER,
  type WithValue,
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
  acceptanceOf,
  inputsOf,
  instructionsOf,
  missingInputs,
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

describe("missingInputs", () => {
  /** `a` ran again and failed, so its last execution returned nothing. */
  const failedSecond = (): WorkflowRun =>
    go(failNode(back(returned(begin(), "one")), "a", "boom"));

  it("names a declared input that has no value", () => {
    expect(missingInputs(begin(), last, [])).toEqual(["a.v"]);
    expect(missingInputs(failedSecond(), last, [])).toEqual(["a.v"]);
  });

  it("names nothing when the input has a value", () => {
    expect(missingInputs(returned(begin(), "one"), last, [])).toEqual([]);
  });

  it("leaves out an optional input", () => {
    const node = agent("c", "", [{ node: "a", output: "v", optional: true }]);
    expect(missingInputs(begin(), node, [])).toEqual([]);
  });

  it("names an input with rounds all only when no entry has a value", () => {
    const none = go(failNode(begin(), "a", "boom"));
    expect(missingInputs(none, all, [])).toEqual(["a.v"]);
    expect(missingInputs(failedSecond(), all, [])).toEqual([]);
  });

  it("names nothing for an end", () => {
    const end: GraphNode = {
      id: "ok",
      kind: "end",
      name: "ok",
      result: "success",
      outputs: [{ name: "answer", node: "a", output: "v" }],
    };
    expect(missingInputs(begin(), end, [])).toEqual([]);
  });

  it("names an output that a workflow node ended without", () => {
    const sub: GraphNode = {
      id: "a",
      kind: "workflow",
      shape: "sub",
      outcomes: ["done", "fail"],
      outputs: [{ name: "v", type: "text" }],
    };
    const graph: Graph = { start: "a", nodes: [sub, agent("b")], edges };
    const run = go(finishNode(go(startRun(graph, {})), "a", "done", {}));
    expect(missingInputs(run, last, [])).toEqual(["a.v"]);
  });

  const output = { node: "a", output: "v" };
  const wanted = { type: "text", description: "", required: true } as const;

  const nested = (values: Record<string, WithValue>): GraphNode => ({
    id: "c",
    kind: "workflow",
    shape: "sub",
    with: values,
    outcomes: ["done"],
  });

  it("names the references of `with` that came out empty", () => {
    const node = nested({
      title: output,
      goal: { parameter: "goal" },
      fixed: "x",
    });
    const shape = ["title", "goal", "fixed"].map((name) => ({
      ...wanted,
      name,
    }));
    expect([...missingInputs(begin(), node, shape)].sort()).toEqual([
      "goal",
      "title",
    ]);
  });

  it("leaves out the references of `with` that have a value", () => {
    const node = nested({ title: output, goal: { parameter: "goal" } });
    const shape = ["title", "goal"].map((name) => ({ ...wanted, name }));
    const run = returned(go(startRun(g, { goal: "y" })), "one");
    expect(missingInputs(run, node, shape)).toEqual([]);
  });

  it("leaves out a shape parameter that is optional or has a default", () => {
    const node = nested({ note: output, mode: output });
    const shape = [
      { ...wanted, name: "note", required: false },
      { ...wanted, name: "mode", default: "x" },
    ];
    expect(missingInputs(begin(), node, shape)).toEqual([]);
  });

  it("leaves out an item, which is filled per item", () => {
    const node = nested({ title: { item: true }, goal: { item: "name" } });
    const shape = ["title", "goal"].map((name) => ({ ...wanted, name }));
    expect(missingInputs(begin(), node, shape)).toEqual([]);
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

  const judged = (acceptance: string, instructions = ""): GraphNode => ({
    ...(agent("c", instructions) as AgentNode),
    acceptance,
  });

  it("fills the acceptance, naming the input for a data parameter", () => {
    const node = judged("{{bug}} is gone from {{repo}}.");
    expect(acceptanceOf(run, node)).toBe(
      "see the input `bug` is gone from web.",
    );
  });

  it("has no acceptance without criteria or for a node not an agent", () => {
    const ask: GraphNode = {
      id: "h",
      kind: "human",
      instructions: text,
      outcomes: ["done"],
    };
    expect(acceptanceOf(run, agent("c", text))).toBe("");
    expect(acceptanceOf(run, ask)).toBe("");
  });

  it.each([
    ["only the acceptance", "Look at {{repo}}."],
    ["the instructions too", text],
  ])(
    "gives once as an input a data parameter that %s names",
    (_, instructions) => {
      const node = judged("{{bug}} is gone.", instructions);
      expect(inputsOf(run, node)).toEqual([bug]);
    },
  );
});
