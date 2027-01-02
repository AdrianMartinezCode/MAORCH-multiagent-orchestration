import { describe, expect, it } from "vitest";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import type {
  AgentNode,
  ForEach,
  Graph,
  GraphEdge,
  GraphParameter,
  GraphValue,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  type Execution,
  executionsUsed,
  type RunValues,
  type WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
import { finishNode } from "../../../src/features/workflows/domain/model/run-finish.ts";
import { decideNode } from "../../../src/features/workflows/domain/model/run-hold.ts";
import { instructionsOf } from "../../../src/features/workflows/domain/model/run-inputs.ts";
import {
  decideItem,
  failItem,
  finishItem,
  holdItem,
  releaseItem,
} from "../../../src/features/workflows/domain/model/run-item-steps.ts";
import {
  giveItems,
  itemInputs,
  startItems,
} from "../../../src/features/workflows/domain/model/run-items.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { agent, changed, edge, end, expectValid } from "./support/check.ts";

const list: GraphParameter = {
  name: "list",
  type: "list",
  description: "",
  required: false,
};

type Shape = {
  readonly forEach?: Partial<ForEach>;
  readonly node?: Partial<AgentNode>;
  /** Draws an `error` edge from f to `fix`. */
  readonly errorEdge?: boolean;
  readonly maxExecutions?: number;
};

/** f runs once per item of `list`; each of its outcomes leads elsewhere. */
function each({
  forEach = {},
  node = {},
  errorEdge = false,
  maxExecutions,
}: Shape = {}): Graph {
  const after = ["next", "poor", "worst", ...(errorEdge ? ["fix"] : [])];
  const edges: GraphEdge[] = [
    edge("f", "next", "good"),
    edge("f", "poor", "meh"),
    edge("f", "worst", "bad"),
    ...(errorEdge ? [edge("f", "fix", "error")] : []),
    ...after.map((id) => edge(id, "done")),
    // `max_runs` is allowed only on a node that a loop edge enters.
    ...("maxRuns" in node
      ? [edge("f", "f", "bad", { maxTimes: 1 }), edge("f", "done", "exhausted")]
      : []),
  ];
  const graph: Graph = {
    start: "f",
    parameters: [list],
    nodes: [
      agent("f", {
        outcomes: ["good", "meh", "bad"],
        outputs: [{ name: "note", type: "text" }],
        forEach: { over: { parameter: "list" }, ...forEach },
        ...node,
      }),
      ...after.map((id) => agent(id)),
      end("done"),
    ],
    edges,
    ...(maxExecutions === undefined ? {} : { limits: { maxExecutions } }),
  };
  expectValid(graph);
  return graph;
}

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

const begin = (g: Graph, parameters: RunValues = {}): WorkflowRun =>
  go(startRun(g, parameters));

const of = (run: WorkflowRun, node = "f"): Execution =>
  run.executions.filter((e) => e.node === node).at(-1) as Execution;

const states = (run: WorkflowRun) => of(run).items?.map((i) => i.state);

const running = (run: WorkflowRun): string[] =>
  run.executions.filter((e) => e.state === "running").map((e) => e.node);

/** What the caller does after a change: start items, or the nodes now due. */
const settle = (run: WorkflowRun): WorkflowRun =>
  of(run).state === "running" ? startItems(run, "f").run : go(run);

/** A run of `g` over `items`, with the first ones started. */
const over = (g: Graph, items: readonly GraphValue[]): WorkflowRun =>
  settle(giveItems(begin(g, { list: items }), "f"));

const finish = (
  run: WorkflowRun,
  index: number,
  outcome = "good",
  note = `n${index}`,
): WorkflowRun => settle(finishItem(run, "f", index, outcome, { note }));

const fail = (run: WorkflowRun, index: number): WorkflowRun =>
  settle(failItem(run, "f", index, "boom"));

const abc = ["a", "b", "c"];

const result = (item: string, outcome: string, note: string) => ({
  item,
  outcome,
  outputs: { note },
});

describe("giveItems", () => {
  it("gives the node one waiting item per entry of a parameter", () => {
    const run = giveItems(begin(each(), { list: ["a", "b"] }), "f");

    expect(of(run).state).toBe("running");
    expect(of(run).items).toEqual([
      { item: "a", state: "waiting", runs: 0 },
      { item: "b", state: "waiting", runs: 0 },
    ]);
    expect(of(run).leftOut).toEqual([]);
  });

  /** a finds a list, b runs once per entry of it. */
  const found: Graph = {
    start: "a",
    nodes: [
      agent("a", {
        outputs: [
          { name: "found", type: "list" },
          { name: "note", type: "text" },
        ],
      }),
      agent("b", {
        instructions: "Look at it.",
        inputs: [{ node: "a", output: "note" }],
        forEach: { over: { node: "a", output: "found" } },
      }),
      end("done"),
    ],
    edges: [edge("a", "b"), edge("b", "done")],
  };
  const given = () => {
    expectValid(found);
    const outputs = { found: ["SECRET-ITEM", "other"], note: "seen" };
    const run = go(finishNode(begin(found), "a", "done", outputs));
    return giveItems(run, "b");
  };

  it("takes the list from an output of an earlier node", () => {
    expect(of(given(), "b").items?.map((i) => i.item)).toEqual([
      "SECRET-ITEM",
      "other",
    ]);
  });

  it("gives an item the node's inputs and the item as data", () => {
    const run = startItems(given(), "b").run;

    expect(itemInputs(run, "b", 0)).toEqual([
      {
        name: "a.note",
        node: "a",
        output: "note",
        rounds: "last",
        entries: [{ round: 1, value: "seen" }],
      },
      { name: "item", item: true, value: "SECRET-ITEM" },
    ]);
  });

  it("keeps the text of an item out of the instructions", () => {
    const run = startItems(given(), "b").run;
    const node = run.graph.nodes.find((n) => n.id === "b");

    expect(node && instructionsOf(run, node)).toBe("Look at it.");
  });

  it("leaves out what is past max", () => {
    const run = giveItems(
      begin(each({ forEach: { max: 2 } }), { list: abc }),
      "f",
    );

    expect(of(run).items?.map((i) => i.item)).toEqual(["a", "b"]);
    expect(of(run).leftOut).toEqual(["c"]);
  });

  it.each([
    ["without max", undefined],
    ["with a higher max", 30],
  ])("gives at most 20 items %s", (_, max) => {
    const items = Array.from({ length: 25 }, (_, i) => i);
    // Built past checkGraph, which may refuse a max over the cap.
    const graph = changed(each(), "f", {
      forEach: { over: { parameter: "list" }, max },
    });

    const run = giveItems(begin(graph, { list: items }), "f");

    expect(of(run).items?.map((i) => i.item)).toEqual(items.slice(0, 20));
    expect(of(run).leftOut).toEqual(items.slice(20));
  });

  it.each([
    ["an empty list", { list: [] }],
    ["a parameter without a value", {}],
  ] as [string, RunValues][])(
    "ends the node with its best outcome on %s",
    (_, parameters) => {
      const run = giveItems(begin(each(), parameters), "f");

      expect(of(run)).toMatchObject({
        state: "ended",
        outcome: "good",
        outputs: { results: [], left_out: [] },
        took: [{ to: "next", on: "good" }],
      });
      expect(of(run).outputs).not.toHaveProperty("failed_items");
      expect(running(go(run))).toEqual(["next"]);
    },
  );

  it("gives empty failed_items when there are no items", () => {
    const g = each({ forEach: { allowFailedItems: true } });

    const run = giveItems(begin(g, { list: [] }), "f");

    expect(of(run).outputs).toEqual({
      results: [],
      left_out: [],
      failed_items: [],
    });
  });

  it("refuses a node that is not running", () => {
    const run = begin(each(), { list: abc });

    expect(() => giveItems(run, "next")).toThrow(InvalidRunStepError);
  });

  it("refuses a node without for_each, whose execution has no items", () => {
    const run = begin(changed(each(), "f", { forEach: undefined }));

    expect(of(run)).not.toHaveProperty("items");
    expect(() => giveItems(run, "f")).toThrow(InvalidRunStepError);
  });

  it("refuses to give the items a second time", () => {
    const run = giveItems(begin(each(), { list: abc }), "f");

    expect(() => giveItems(run, "f")).toThrow(InvalidRunStepError);
  });
});

describe("startItems", () => {
  it("runs one item at a time by default", () => {
    const first = startItems(giveItems(begin(each(), { list: abc }), "f"), "f");

    expect(first.started).toEqual([{ index: 0, runs: 1, resumed: false }]);
    expect(states(first.run)).toEqual(["running", "waiting", "waiting"]);
    expect(startItems(first.run, "f").started).toEqual([]);
  });

  it("runs at most atOnce items side by side", () => {
    const g = each({ forEach: { atOnce: 2 } });
    const first = startItems(giveItems(begin(g, { list: abc }), "f"), "f");

    expect(first.started).toEqual([
      { index: 0, runs: 1, resumed: false },
      { index: 1, runs: 1, resumed: false },
    ]);
    const second = startItems(
      finishItem(first.run, "f", 1, "good", { note: "" }),
      "f",
    );
    expect(second.started).toEqual([{ index: 2, runs: 1, resumed: false }]);
    expect(states(second.run)).toEqual(["running", "ended", "running"]);
  });
});

describe("finishItem", () => {
  it("ends the item and keeps the node running until the last one", () => {
    const run = finish(over(each(), ["a", "b"]), 0, "meh", "x");

    expect(of(run).items?.[0]).toMatchObject({
      state: "ended",
      outcome: "meh",
      outputs: { note: "x" },
    });
    expect(of(run).state).toBe("running");
    expect(running(go(run))).toEqual(["f"]);
  });

  it("returns the results in the order of the list", () => {
    let run = over(each({ forEach: { atOnce: 3 } }), abc);

    run = finish(finish(finish(run, 2), 0), 1);

    expect(of(run).state).toBe("ended");
    expect(of(run).outputs).toEqual({
      results: [
        result("a", "good", "n0"),
        result("b", "good", "n1"),
        result("c", "good", "n2"),
      ],
      left_out: [],
    });
  });

  it("returns what was left out with the results", () => {
    const run = finish(over(each({ forEach: { max: 1 } }), abc), 0);

    expect(of(run).outputs).toEqual({
      results: [result("a", "good", "n0")],
      left_out: ["b", "c"],
    });
  });

  it("ends the node once, with the worst outcome of its items", () => {
    let run = over(each(), abc);

    run = finish(finish(finish(run, 0, "good"), 1, "bad"), 2, "meh");

    expect(of(run)).toMatchObject({
      outcome: "bad",
      took: [{ to: "worst", on: "bad" }],
    });
    expect(run.executions.map((e) => e.node)).toEqual(["f", "worst"]);
    expect(run.counts.filter((c) => c.from === "f")).toMatchObject([
      { to: "worst", times: 1 },
    ]);
  });

  it("does not refuse results that are over 16 KB together", () => {
    const note = "x".repeat(10_000);
    let run = over(each(), ["a", "b"]);

    run = finish(finish(run, 0, "good", note), 1, "good", note);

    expect(of(run).state).toBe("ended");
    expect(of(run).outputs?.results).toHaveLength(2);
  });

  it("names every problem of the outcome and outputs in one error", () => {
    const run = over(each(), abc);
    const attempt = () => finishItem(run, "f", 0, "nope", { other: "x" });

    expect(attempt).toThrow(InvalidRunStepError);
    expect(attempt).toThrow(/(?=.*nope)(?=.*other)(?=.*note)/s);
  });

  it.each([
    ["of the wrong type", 3],
    ["over 16 KB", "x".repeat(16 * 1024 + 1)],
  ] as [string, GraphValue][])("refuses an output %s", (_, note) => {
    const run = over(each(), abc);

    expect(() => finishItem(run, "f", 0, "good", { note })).toThrow(
      InvalidRunStepError,
    );
  });

  it("lets an item of a workflow node miss outputs and pass 16 KB", () => {
    const graph = changed(each(), "f", {
      kind: "workflow",
      agent: undefined,
      instructions: undefined,
      shape: "sub",
    });
    const run = over(graph, abc);
    const give = (outputs: RunValues) => () =>
      finishItem(run, "f", 0, "good", outputs);

    expect(give({ note: 3 })).toThrow(InvalidRunStepError);
    expect(give({})).not.toThrow();
    expect(give({ note: "x".repeat(16 * 1024 + 1) })).not.toThrow();
  });

  it("refuses an item that is not running", () => {
    const run = finish(over(each(), abc), 0);
    const attempt = (index: number) => () =>
      finishItem(run, "f", index, "good", { note: "" });

    expect(attempt(0)).toThrow(InvalidRunStepError);
    expect(attempt(2)).toThrow(InvalidRunStepError);
  });
});

describe("failItem", () => {
  const two = { forEach: { atOnce: 2 } };

  it("holds the node for its owner when there is no error edge", () => {
    const run = fail(over(each(), abc), 0);

    expect(of(run)).toMatchObject({ state: "held", heldFor: "owner" });
    expect(of(run).error).toMatch(/item 1\b/);
    expect(of(run).items?.[0]).toMatchObject({
      state: "ended",
      error: "boom",
    });
    expect(of(run).items?.slice(1)).toEqual([
      { item: "b", state: "waiting", runs: 0 },
      { item: "c", state: "waiting", runs: 0 },
    ]);
  });

  it("takes the error edge of the node", () => {
    const run = fail(finish(over(each({ errorEdge: true }), abc), 0), 1);

    expect(of(run)).toMatchObject({
      state: "ended",
      took: [{ to: "fix", on: "error" }],
    });
    expect(of(run).error).toMatch(/item 2\b/);
    expect(running(run)).toEqual(["fix"]);
  });

  it("lets running items finish and starts no new one", () => {
    let run = fail(over(each(two), abc), 0);

    expect(of(run).state).toBe("running");
    expect(states(run)).toEqual(["ended", "running", "waiting"]);
    run = finish(run, 1);
    expect(of(run)).toMatchObject({ state: "held", heldFor: "owner" });
    expect(states(run)).toEqual(["ended", "ended", "waiting"]);
  });

  it("waits for the held items before it fails the node", () => {
    let run = settle(holdItem(over(each(), abc), "f", 0, "answer"));

    run = fail(run, 1);

    expect(of(run).state).toBe("running");
    expect(states(run)).toEqual(["held", "ended", "waiting"]);
    run = finish(settle(releaseItem(run, "f", 0)), 0);
    expect(of(run)).toMatchObject({ state: "held", heldFor: "owner" });
  });

  const allowing = (errorEdge = false) =>
    each({ forEach: { allowFailedItems: true }, errorEdge });

  it("lists an allowed failure apart, out of the results and outcome", () => {
    let run = fail(finish(over(allowing(), abc), 0, "good"), 1);

    run = finish(run, 2, "meh");

    expect(of(run)).toMatchObject({ state: "ended", outcome: "meh" });
    expect(of(run).outputs).toEqual({
      results: [result("a", "good", "n0"), result("c", "meh", "n2")],
      left_out: [],
      failed_items: [{ item: "b", error: "boom" }],
    });
  });

  const failedBoth = {
    results: [],
    left_out: [],
    failed_items: [
      { item: "a", error: "boom" },
      { item: "b", error: "boom" },
    ],
  };

  it("takes the error edge when all allowed items failed", () => {
    const run = fail(fail(over(allowing(true), ["a", "b"]), 0), 1);

    expect(of(run)).toMatchObject({
      state: "ended",
      outcome: "error",
      outputs: failedBoth,
      took: [{ to: "fix", on: "error" }],
    });
  });

  it("holds for the owner when all failed and no edge takes error", () => {
    const run = fail(fail(over(allowing(), ["a", "b"]), 0), 1);

    expect(of(run)).toMatchObject({
      state: "held",
      heldFor: "owner",
      outcome: "error",
      outputs: failedBoth,
    });
  });

  it("starts the items afresh when the owner runs the node again", () => {
    let run = fail(over(each(), ["a", "b"]), 0);

    run = decideNode(run, "f", { kind: "again" });

    expect(of(run)).toMatchObject({ number: 2, state: "running" });
    expect(of(run)).not.toHaveProperty("items");
    run = giveItems(run, "f");
    expect(of(run).items).toEqual([
      { item: "a", state: "waiting", runs: 0 },
      { item: "b", state: "waiting", runs: 0 },
    ]);
  });
});

describe("the cap on executions with for_each", () => {
  const capped = (atOnce = 1) =>
    each({ forEach: { atOnce }, maxExecutions: 3 });
  const abcd = ["a", "b", "c", "d"];

  it("counts each run of an item with the executions", () => {
    const run = finish(over(each(), abc), 0);

    expect(executionsUsed(run)).toBe(3);
  });

  it("leaves out the items that would pass the cap", () => {
    let run = finish(over(capped(), abcd), 0);

    run = finish(run, 1);

    expect(run.stopped).toBe("cap");
    expect(of(run).state).toBe("ended");
    expect(of(run).items).toHaveLength(2);
    expect(of(run).leftOut).toEqual(["c", "d"]);
    expect(of(run).outputs).toMatchObject({ left_out: ["c", "d"] });
    expect(of(run).outputs?.results).toHaveLength(2);
  });

  it("ends a node cut short when its other items have ended", () => {
    let run = over(capped(2), abcd);

    run = finish(run, 0);

    expect(run.stopped).toBe("cap");
    expect(of(run).state).toBe("running");
    expect(of(run).leftOut).toEqual(["c", "d"]);
    expect(of(finish(run, 1)).state).toBe("ended");
  });

  it("does not start a later node past the shared count", () => {
    const run = finish(finish(over(capped(), ["a", "b"]), 0), 1);

    expect(run.executions.map((e) => e.node)).toEqual(["f"]);
    expect(run.arrivals).toEqual([{ to: "next", from: "f", loop: false }]);
    expect(run.stopped).toBeUndefined();
  });

  /** The cap leaves no execution for any item: f itself is the only one. */
  const none = (forEach: Partial<ForEach> = {}, errorEdge = false) =>
    over(each({ forEach, errorEdge, maxExecutions: 1 }), abc);

  const why = /(?=.*\bcap\b)(?=.*executions)(?=.*for_each)/is;

  it.each([
    ["", {}],
    [", also where items may fail", { allowFailedItems: true }],
  ])("fails a node of which the cap left every item out%s", (_, forEach) => {
    const run = none(forEach);

    expect(run.stopped).toBe("cap");
    expect(of(run)).toMatchObject({ state: "held", heldFor: "owner" });
    expect(of(run).error).toMatch(why);
    expect(of(run)).not.toHaveProperty("outcome");
  });

  it("takes the error edge of a node the cap left without items", () => {
    const run = none({}, true);

    expect(run.stopped).toBe("cap");
    expect(of(run)).toMatchObject({
      state: "ended",
      took: [{ to: "fix", on: "error" }],
    });
    expect(of(run).error).toMatch(why);
    expect(running(go(run))).toEqual([]);
  });

  it("does not run a held node again past the shared count", () => {
    const run = fail(finish(over(capped(), ["a", "b"]), 0), 1);

    expect(of(run).state).toBe("held");
    expect(() => decideNode(run, "f", { kind: "again" })).toThrow(
      InvalidRunStepError,
    );
  });
});

describe("holdItem and releaseItem", () => {
  const held = () => settle(holdItem(over(each(), abc), "f", 0, "answer"));

  it("holds one item while the others go on", () => {
    const run = held();

    expect(of(run).state).toBe("running");
    expect(of(run).items?.[0]).toMatchObject({
      state: "held",
      heldFor: "answer",
    });
    expect(states(run)).toEqual(["held", "running", "waiting"]);
  });

  it("runs a released item on when a place is free", () => {
    const run = holdItem(over(each(), ["a"]), "f", 0, "approval");

    const released = releaseItem(run, "f", 0);

    expect(of(released).items?.[0]).toEqual({
      item: "a",
      state: "running",
      runs: 1,
    });
  });

  it("queues a released item until a place is free, and resumes it", () => {
    let run = releaseItem(held(), "f", 0);

    expect(of(run).items?.[0]).toMatchObject({
      state: "waiting",
      queued: "resume",
      runs: 1,
    });
    run = finishItem(run, "f", 1, "good", { note: "" });
    const next = startItems(run, "f");
    expect(next.started).toEqual([{ index: 0, runs: 1, resumed: true }]);
  });

  it("refuses to hold an item that is not running", () => {
    const run = over(each(), abc);

    expect(() => holdItem(run, "f", 1, "answer")).toThrow(InvalidRunStepError);
  });
});

describe("decideItem", () => {
  const owned = (g: Graph = each(), items: readonly string[] = abc) =>
    settle(holdItem(over(g, items), "f", 0, "owner"));

  it("refuses an item that is not held for its owner", () => {
    const run = settle(holdItem(over(each(), abc), "f", 0, "answer"));

    expect(() => decideItem(run, "f", 0, { kind: "again" })).toThrow(
      InvalidRunStepError,
    );
  });

  it("ends the item with the outcome and outputs the owner takes", () => {
    const run = decideItem(owned(), "f", 0, {
      kind: "take",
      on: "meh",
      outputs: { note: "mine" },
    });

    expect(of(run).items?.[0]).toMatchObject({
      state: "ended",
      outcome: "meh",
      outputs: { note: "mine" },
    });
  });

  it.each([
    ["an unknown outcome", "nope", { note: "" }],
    ["missing outputs", "good", {}],
  ] as [string, string, RunValues][])(
    "refuses to take %s",
    (_, on, outputs) => {
      const run = owned();

      expect(() =>
        decideItem(run, "f", 0, { kind: "take", on, outputs }),
      ).toThrow(InvalidRunStepError);
    },
  );

  it("runs the item again at once when a place is free", () => {
    const run = decideItem(owned(each(), ["a"]), "f", 0, { kind: "again" });

    expect(of(run).items?.[0]).toEqual({
      item: "a",
      state: "running",
      runs: 2,
    });
  });

  it("queues the item to run again until a place is free", () => {
    let run = decideItem(owned(), "f", 0, { kind: "again" });

    expect(of(run).items?.[0]).toMatchObject({
      state: "waiting",
      queued: "again",
      runs: 2,
    });
    run = finishItem(run, "f", 1, "good", { note: "" });
    const next = startItems(run, "f");
    expect(next.started).toEqual([{ index: 0, runs: 2, resumed: false }]);
  });

  it.each([
    [
      "at the cap on executions",
      () => owned(each({ maxExecutions: 2 }), ["a"]),
    ],
    [
      "at the node's maxRuns",
      () => owned(each({ node: { maxRuns: 1 } }), ["a"]),
    ],
    [
      "after a failure that is not allowed",
      () => fail(owned(each({ forEach: { atOnce: 2 } })), 1),
    ],
  ])("refuses to run an item again %s", (_, state) => {
    const run = state();

    expect(() => decideItem(run, "f", 0, { kind: "again" })).toThrow(
      InvalidRunStepError,
    );
  });

  it("counts an item as failed by the owner's choice", () => {
    const g = each({ forEach: { allowFailedItems: true } });

    const run = decideItem(owned(g, ["a"]), "f", 0, {
      kind: "fail",
      error: "given up",
    });

    expect(of(run).outputs).toMatchObject({
      results: [],
      failed_items: [{ item: "a", error: "given up" }],
    });
  });

  it("fails the node when the owner's failure is not allowed", () => {
    const run = decideItem(owned(each(), ["a"]), "f", 0, { kind: "fail" });

    expect(of(run)).toMatchObject({ state: "held", heldFor: "owner" });
    expect(of(run).error).toMatch(/item 1\b/);
  });
});
