import { describe, expect, it } from "vitest";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import {
  GRAPH_CAPS,
  type Graph,
  type GraphNode,
  type GraphOutput,
  OWNER,
  type ValueType,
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
  decideNode,
  holdNode,
} from "../../../src/features/workflows/domain/model/run-hold.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

/** `a`, then `b` on every outcome of `a`. */
function running(a: GraphNode): WorkflowRun {
  const b: GraphNode = { id: "b", kind: "end", name: "b", result: "success" };
  const outcomes = a.kind === "end" ? [] : a.outcomes;
  const graph: Graph = {
    start: "a",
    nodes: [a, b],
    edges: outcomes.map((on) => ({ from: "a", to: "b", on })),
  };
  return go(startRun(graph, {}));
}

const agent = (outputs: readonly GraphOutput[]): GraphNode => ({
  id: "a",
  kind: "agent",
  agent: OWNER,
  instructions: "",
  outcomes: ["done", "pass", "fail"],
  outputs,
});

const one = (type: ValueType): GraphNode => agent([{ name: "value", type }]);

const human = (multiple: boolean): GraphNode => ({
  id: "a",
  kind: "human",
  instructions: "",
  outcomes: ["done"],
  multiple,
});

const two = agent([
  { name: "title", type: "text" },
  { name: "count", type: "number" },
]);

const finish =
  (node: GraphNode, outputs: RunValues, outcome = "done") =>
  () =>
    finishNode(running(node), "a", outcome, outputs);

/** The message of the refusal. */
function refusal(step: () => unknown): string {
  expect(step).toThrow(InvalidRunStepError);
  try {
    step();
  } catch (error) {
    return (error as Error).message;
  }
  return "";
}

const cap = GRAPH_CAPS.outputBytes;

describe("finishNode outputs", () => {
  it("refuses an output the node does not declare", () => {
    const step = finish(one("text"), { value: "x", extra: "y" });
    expect(refusal(step)).toContain("extra");
  });

  it.each(["done", "pass", "fail"])(
    "refuses a missing declared output on the outcome %s",
    (outcome) => {
      const step = finish(two, { title: "x" }, outcome);
      expect(refusal(step)).toContain("count");
    },
  );

  it.each<[ValueType, RunValues]>([
    ["text", { value: 1 }],
    ["number", { value: "1" }],
    ["boolean", { value: "true" }],
    ["list", { value: "a" }],
  ])("refuses a value that is not of the type %s", (type, outputs) => {
    expect(refusal(finish(one(type), outputs))).toContain("value");
  });

  it("refuses a string over 16 KB, measured in UTF-8 bytes", () => {
    const value = "é".repeat(cap / 2 + 1);
    const message = refusal(finish(one("text"), { value }));
    expect(message).toContain("value");
    expect(message).toContain("a path or a branch");
  });

  it("accepts a string of exactly 16 KB and refuses one byte more", () => {
    const node = one("text");
    expect(finish(node, { value: "x".repeat(cap) })).not.toThrow();
    const over = finish(node, { value: "x".repeat(cap + 1) });
    expect(refusal(over)).toContain("a path or a branch");
  });

  it.each<[ValueType, (text: string) => RunValues]>([
    ["list", (text) => ({ value: [text] })],
    ["json", (text) => ({ value: { k: text } })],
  ])("measures a %s output by its JSON", (type, outputs) => {
    const around = JSON.stringify(outputs("").value).length;
    const node = one(type);
    expect(finish(node, outputs("x".repeat(cap - around)))).not.toThrow();
    const over = finish(node, outputs("x".repeat(cap - around + 1)));
    expect(refusal(over)).toContain("a path or a branch");
  });

  it("names every problem in one message, an unknown outcome too", () => {
    const step = finish(two, { count: "many", extra: 1 }, "maybe");
    const message = refusal(step);
    expect(message).toContain("has no outcome");
    expect(message).toContain("title");
    expect(message).toContain("count");
    expect(message).toContain("extra");
  });

  it("wants the text of a human node", () => {
    expect(refusal(finish(human(false), {}))).toContain("text");
    const choosing = finish(human(false), { text: "x", choices: ["done"] });
    expect(refusal(choosing)).toContain("choices");
  });

  it("wants the choices of a human node that takes several", () => {
    expect(refusal(finish(human(true), { text: "x" }))).toContain("choices");
  });
});

describe("finishNode outputs of a workflow node", () => {
  const nested = (outputs: readonly GraphOutput[]): GraphNode => ({
    id: "a",
    kind: "workflow",
    shape: "sub",
    outcomes: ["done"],
    outputs,
  });
  const both = nested([
    { name: "title", type: "text" },
    { name: "count", type: "number" },
  ]);

  it("accepts a declared output that is missing", () => {
    expect(finish(both, { title: "x" })).not.toThrow();
  });

  it("holds no size cap over an output", () => {
    const node = nested([{ name: "value", type: "text" }]);
    expect(finish(node, { value: "x".repeat(cap + 1) })).not.toThrow();
  });

  it("refuses unknown outputs and outcomes and wrong types only", () => {
    const step = finish(both, { count: "many", extra: 1 }, "maybe");
    const message = refusal(step);
    expect(message).toContain("has no outcome");
    expect(message).toContain("count");
    expect(message).toContain("extra");
    expect(message).not.toContain("missing");
  });
});

describe("decideNode outputs", () => {
  const held = (): WorkflowRun => go(failNode(running(two), "a", "boom"));
  const take = (outputs?: RunValues) => () =>
    decideNode(held(), "a", {
      kind: "take",
      on: "done",
      ...(outputs ? { outputs } : {}),
    });

  it("wants from the owner the outputs that a node never returned", () => {
    const message = refusal(take());
    expect(message).toContain("title");
    expect(message).toContain("count");
    expect(take({ title: "x", count: 1 })).not.toThrow();
  });

  it("names every problem of the owner's outputs in one message", () => {
    const message = refusal(take({ count: "many", extra: 1 }));
    expect(message).toContain("title");
    expect(message).toContain("count");
    expect(message).toContain("extra");
  });

  it("refuses an output of the owner over 16 KB", () => {
    const step = take({ title: "x".repeat(cap + 1), count: 1 });
    expect(refusal(step)).toContain("a path or a branch");
  });

  /** `a` with an `error` edge, held for its owner without having returned. */
  const takeError = (outputs?: RunValues) => () => {
    const graph: Graph = {
      start: "a",
      nodes: [two, { id: "b", kind: "end", name: "b", result: "success" }],
      edges: [
        { from: "a", to: "b", on: "done" },
        { from: "a", to: "b", on: "error" },
      ],
    };
    const held = holdNode(go(startRun(graph, {})), "a", "owner");
    return decideNode(held, "a", {
      kind: "take",
      on: "error",
      ...(outputs ? { outputs } : {}),
    });
  };

  it("lets the owner take error without the outputs of the node", () => {
    expect(takeError()).not.toThrow();
  });

  it("checks the outputs that the owner does give with error", () => {
    const message = refusal(takeError({ count: "many", extra: 1 }));
    expect(message).toContain("count");
    expect(message).toContain("extra");
  });
});
