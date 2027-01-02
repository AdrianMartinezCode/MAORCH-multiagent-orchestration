import { describe, expect, it } from "vitest";
import type {
  Graph,
  GraphParameter,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  checkGraph,
  type KnownParts,
  type KnownShape,
} from "../../../src/features/workflows/domain/model/graph-check.ts";
import type {
  RunValues,
  WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
import { finishNode } from "../../../src/features/workflows/domain/model/run-finish.ts";
import { holdNode } from "../../../src/features/workflows/domain/model/run-hold.ts";
import { instructionsOf } from "../../../src/features/workflows/domain/model/run-inputs.ts";
import { giveItems } from "../../../src/features/workflows/domain/model/run-items.ts";
import {
  isOver,
  runResult,
} from "../../../src/features/workflows/domain/model/run-result.ts";
import {
  type Revision,
  reviseRun,
} from "../../../src/features/workflows/domain/model/run-revision.ts";
import { raisedProblems } from "../../../src/features/workflows/domain/model/run-revision-graph.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import {
  added,
  agent,
  changed,
  edge,
  end,
  expectValid,
  forked,
  line,
  looped,
} from "./support/check.ts";
import { known } from "./support/graphs.ts";

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

const begin = (g: Graph, parameters: RunValues = {}): WorkflowRun =>
  go(startRun(g, parameters));

const done = (
  run: WorkflowRun,
  node: string,
  outcome = "done",
  outputs: RunValues = {},
): WorkflowRun => go(finishNode(run, node, outcome, outputs));

const revise = (
  run: WorkflowRun,
  graph: Graph,
  extra: Partial<Revision> = {},
) =>
  reviseRun(run, graph, {
    by: "agent",
    reason: "the plan changed",
    known,
    ...extra,
  });

function accepted(
  run: WorkflowRun,
  graph: Graph,
  extra: Partial<Revision> = {},
): WorkflowRun {
  expectValid(graph, extra.known ?? known);
  const revised = revise(run, graph, extra);
  if ("problems" in revised) {
    throw new Error(`refused: ${JSON.stringify(revised.problems)}`);
  }
  return revised.run;
}

function problemsOf(
  run: WorkflowRun,
  graph: Graph,
  extra: Partial<Revision> = {},
) {
  const revised = revise(run, graph, extra);
  return "problems" in revised ? revised.problems : [];
}

/** The one problem of a graph that passes `checkGraph` on its own. */
function refused(
  run: WorkflowRun,
  graph: Graph,
  at: string,
  problem: RegExp,
  extra: Partial<Revision> = {},
): void {
  expectValid(graph, extra.known ?? known);
  const found = problemsOf(run, graph, extra);
  expect(found.map((p) => p.at)).toEqual([at]);
  expect(found[0]?.problem).toMatch(problem);
}

const running = (run: WorkflowRun): string[] =>
  run.executions
    .filter((e) => e.state === "running")
    .map((e) => e.node)
    .sort();

/** `graph` with a loop into `b`, which `max_runs` on `b` needs. */
const loopedAtB = (graph: Graph): Graph => ({
  ...graph,
  edges: [
    ...graph.edges,
    edge("b", "b", "done", { maxTimes: 1 }),
    edge("b", "done", "exhausted"),
  ],
});

/** `line` without its node `a`. */
const fromB: Graph = {
  start: "b",
  nodes: [agent("b"), end("done")],
  edges: [edge("b", "done")],
};

/** `line` without its node `b`. */
const onlyA: Graph = {
  start: "a",
  nodes: [agent("a"), end("done")],
  edges: [edge("a", "done")],
};

/** `line` with c between b and the end. */
const longer: Graph = {
  start: "a",
  nodes: [agent("a"), agent("b"), agent("c"), end("done")],
  edges: [edge("a", "b"), edge("b", "c"), edge("c", "done")],
};

/** s forks to the end node `early` and to x. */
const twoEnds: Graph = {
  start: "s",
  nodes: [agent("s"), agent("x"), end("early"), end("done")],
  edges: [edge("s", "early"), edge("s", "x"), edge("x", "done")],
};

/** `line` with more on b: two outcomes and an output. */
const rich: Graph = changed(
  added(line, [], [edge("b", "done", "other")]),
  "b",
  {
    outcomes: ["done", "other"],
    outputs: [{ name: "note", type: "text" }],
  },
);

describe("reviseRun", () => {
  it("counts no revision on a run that just started", () => {
    expect(startRun(line, {}).revision).toBe(0);
  });

  it("gives the new graph and counts the revision, keeping the state", () => {
    const run = done(begin(looped), "a");
    const before = structuredClone(run);
    const next = changed(looped, "a", { instructions: "again" });

    const revised = accepted(run, next);

    expect(revised).toEqual({ ...before, graph: next, revision: 1 });
    expect(run).toEqual(before);
  });

  it("starts nothing", () => {
    const run = startRun(line, {});

    const revised = accepted(run, longer);

    expect(revised.executions).toEqual([]);
    expect(revised.arrivals).toEqual(run.arrivals);
  });

  it("refuses a blank reason", () => {
    refused(begin(line), longer, "graph", /reason/i, { reason: "  " });
  });

  it("refuses an eleventh revision", () => {
    let run = begin(line);
    for (let i = 0; i < 10; i++) run = accepted(run, line);

    expect(run.revision).toBe(10);
    refused(run, longer, "graph", /revision/i);
  });

  it("refuses to revise a run that is over", () => {
    const run = done(done(begin(line), "a"), "b");

    expect(isOver(run)).toBe(true);
    refused(run, longer, "graph", /over|ended|finished/i);
  });

  it("refuses a graph with the problems of checkGraph", () => {
    const bad = changed(line, "b", { agent: "ghost" });
    const expected = checkGraph(bad, known);

    expect(expected).toHaveLength(1);
    expect(revise(begin(line), bad)).toEqual({ problems: expected });
  });

  it("refuses to remove a node that ran", () => {
    refused(done(begin(line), "a"), fromB, "node a", /remov|keep/i);
  });

  it("refuses to remove a node that is running", () => {
    refused(done(begin(line), "a"), onlyA, "node b", /remov|keep/i);
  });

  it("refuses to remove a node that is held", () => {
    const run = holdNode(done(begin(line), "a"), "b", "answer");

    refused(run, onlyA, "node b", /remov|keep/i);
  });

  it("refuses to remove a node that only has an arrival", () => {
    const run = done(done(begin(forked), "s"), "x");
    const next: Graph = {
      start: "s",
      nodes: [agent("s"), agent("x"), agent("y"), end("done")],
      edges: [
        edge("s", "x"),
        edge("s", "y"),
        edge("x", "done"),
        edge("y", "done"),
      ],
    };

    expect(running(run)).toEqual(["y"]);
    refused(run, next, "node j", /remov|keep/i);
  });

  it("refuses to remove an end node that was reached", () => {
    const run = done(begin(twoEnds), "s");
    const next: Graph = {
      start: "s",
      nodes: [agent("s"), agent("x"), end("done")],
      edges: [edge("s", "x"), edge("x", "done")],
    };

    expect(run.ends).toEqual(["early"]);
    refused(run, next, "node early", /remov|keep/i);
  });

  it("refuses another result for a reached end node", () => {
    const run = done(begin(twoEnds), "s");
    const next = changed(twoEnds, "early", { result: "failed" });

    refused(run, next, "node early", /result/i);
  });

  it("refuses another kind for a node that runs", () => {
    const next = changed(line, "b", {
      kind: "human",
      agent: undefined,
      instructions: "Is it right?",
    });

    refused(done(begin(line), "a"), next, "node b", /kind/i);
  });

  it("refuses another agent for a node that runs", () => {
    const next = changed(line, "b", { agent: "reviewer" });

    refused(done(begin(line), "a"), next, "node b", /agent/i);
  });

  it("refuses another shape for a workflow node that runs", () => {
    const shape: KnownShape = {
      parameters: [],
      ends: ["done"],
      outputs: [],
      depth: 0,
      agentParameters: [],
      effortParameters: [],
    };
    const parts: KnownParts = {
      ...known,
      shapes: { sub: shape, other: shape },
    };
    const nesting = (name: string): Graph =>
      changed(line, "b", {
        kind: "workflow",
        agent: undefined,
        instructions: undefined,
        shape: name,
      });
    const run = done(begin(nesting("sub")), "a");

    refused(run, nesting("other"), "node b", /shape/i, { known: parts });
  });

  it.each([
    ["running", (run: WorkflowRun) => run],
    ["held", (run: WorkflowRun) => holdNode(run, "b", "approval")],
  ])("refuses to take an outcome from a %s node", (_, state) => {
    const run = state(done(begin(rich), "a"));
    const next = changed({ ...rich, edges: line.edges }, "b", {
      outcomes: ["done"],
    });

    refused(run, next, "node b", /outcome/i);
  });

  it.each([
    ["removed", []],
    ["of another type", [{ name: "note", type: "number" }]],
  ])("refuses a declared output of an active node %s", (_, outputs) => {
    const run = done(begin(rich), "a");

    refused(run, changed(rich, "b", { outputs }), "node b", /output/i);
  });

  it("lets an active node gain outcomes and outputs", () => {
    const run = done(begin(line), "a");

    expect(accepted(run, rich).revision).toBe(1);
  });

  it("lets an ended node lose outcomes and outputs", () => {
    const old = changed(added(line, [], [edge("a", "b", "other")]), "a", {
      outcomes: ["done", "other"],
      outputs: [{ name: "note", type: "text" }],
    });
    const run = done(begin(old), "a", "done", { note: "n" });

    expect(accepted(run, line).revision).toBe(1);
  });

  const loopTimes = (maxTimes: number): Graph => ({
    ...looped,
    edges: looped.edges.map((e) =>
      e.maxTimes === undefined ? e : { ...e, maxTimes },
    ),
  });
  const runsOfB = (maxRuns?: number): Graph =>
    loopedAtB(changed(line, "b", { maxRuns }));
  const executions = (maxExecutions?: number): Graph => ({
    ...line,
    limits: maxExecutions === undefined ? {} : { maxExecutions },
  });

  const raises: [string, Graph, Graph, string][] = [
    ["max_times", looped, loopTimes(3), "b -again-> a"],
    ["max_runs", runsOfB(3), runsOfB(4), "node b"],
    ["max_runs by removing it", runsOfB(3), runsOfB(), "node b"],
    ["max_executions", executions(5), executions(6), "graph"],
    ["max_executions by removing it", executions(5), executions(), "graph"],
  ];

  it.each(raises)("refuses an agent that raises %s", (_, old, next, at) => {
    refused(begin(old), next, at, /raise|max/i);
  });

  it.each(raises)("lets the human raise %s", (_, old, next) => {
    expect(accepted(begin(old), next, { by: "human" }).graph).toEqual(next);
  });

  it.each([
    ["max_times", looped, loopTimes(1)],
    ["max_runs", runsOfB(3), runsOfB(2)],
    ["max_runs where there was none", runsOfB(), runsOfB(2)],
    ["max_runs by removing one at the cap", runsOfB(10), runsOfB()],
    ["max_executions", executions(5), executions(4)],
    ["max_executions by removing it at the cap", executions(100), executions()],
  ])("lets an agent lower or keep %s", (_, old, next) => {
    expect(accepted(begin(old), next).graph).toEqual(next);
  });

  it("lets an agent draw a new loop", () => {
    expect(accepted(begin(line), looped).revision).toBe(1);
  });

  const title: GraphParameter = {
    name: "title",
    type: "text",
    description: "",
    required: true,
  };
  const count: GraphParameter = { ...title, name: "count", type: "number" };
  const choice: GraphParameter = { ...title, allowed: ["x", "y"] };
  const taking = (...parameters: GraphParameter[]): Graph => ({
    ...line,
    parameters,
  });
  const titled = () => begin(taking(title), { title: "x" });

  it("refuses another type for a parameter with a value", () => {
    const next = taking({ ...title, type: "number" });

    refused(titled(), next, "parameter title", /type|number/i);
  });

  it("refuses a value that is no longer allowed", () => {
    const run = begin(taking(choice), { title: "x" });
    const next = taking({ ...choice, allowed: ["y"] });

    refused(run, next, "parameter title", /allow|one of/i);
  });

  it("refuses a new min_items that the value of the run does not meet", () => {
    const items: GraphParameter = { ...title, name: "items", type: "list" };
    const run = begin(taking(items), { items: ["x"] });
    const next = taking({ ...items, minItems: 2 });

    refused(run, next, "parameter items", /min_items/);
  });

  it("refuses a new required parameter without default or value", () => {
    const next = taking(title, count);

    refused(titled(), next, "parameter count", /required|value|default/i);
  });

  it("accepts a new required parameter with a default", () => {
    const next = taking(title, { ...count, default: 1 });

    expect(accepted(titled(), next).revision).toBe(1);
  });

  it("sees no value for a parameter named like a property of objects", () => {
    const next = taking(title, {
      ...count,
      name: "constructor",
      required: false,
    });

    expect(accepted(titled(), next).revision).toBe(1);
  });

  it("stores the value given for a new parameter", () => {
    const revised = accepted(titled(), taking(title, count), {
      values: { count: 2 },
    });

    expect(revised.parameters).toEqual({ title: "x", count: 2 });
  });

  const optional: GraphParameter = { ...count, required: false };
  const badValues: [string, Graph, RunValues, string, RegExp][] = [
    [
      "a parameter that is not declared",
      taking(title),
      { ghost: "1" },
      "parameter ghost",
      /declar|unknown|no parameter|no such/i,
    ],
    [
      "a parameter that has a value",
      taking(title),
      { title: "z" },
      "parameter title",
      /already|has a value/i,
    ],
    [
      "a value of the wrong type",
      taking(title, optional),
      { count: "three" },
      "parameter count",
      /type|number/i,
    ],
    [
      "a value that is not allowed",
      taking(title, { ...choice, name: "mode" }),
      { mode: "z" },
      "parameter mode",
      /allow|one of/i,
    ],
  ];

  it.each(badValues)(
    "refuses values for %s",
    (_, next, values, at, problem) => {
      refused(titled(), next, at, problem, { values });
    },
  );

  it("reports all problems at once", () => {
    const old = loopedAtB(changed(line, "b", { maxRuns: 3 }));
    const run = done(begin(old), "a");
    const next = loopedAtB(changed(fromB, "b", { maxRuns: 4 }));

    const found = problemsOf(run, next, { reason: "" });

    expect(found.map((p) => p.at).sort()).toEqual([
      "graph",
      "node a",
      "node b",
    ]);
  });

  it("runs a node that was added after a running one", () => {
    let run = accepted(begin(line), longer);

    run = done(done(run, "a"), "b");

    expect(running(run)).toEqual(["c"]);
  });

  it("ends without a node that was removed before it ran", () => {
    const run = done(accepted(begin(line), onlyA), "a");

    expect(run.executions.map((e) => e.node)).toEqual(["a"]);
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe("success");
  });

  it("takes the new edge of a node that was running", () => {
    const next: Graph = {
      start: "a",
      nodes: [agent("a"), agent("c"), end("done")],
      edges: [edge("a", "c"), edge("c", "done")],
    };

    const run = done(accepted(begin(line), next), "a");

    expect(running(run)).toEqual(["c"]);
  });

  it("keeps the edges that a node took", () => {
    const forking = (onDone: string, onOther: string): Graph => ({
      start: "a",
      nodes: [
        agent("a", { outcomes: ["done", "other"] }),
        agent("b"),
        agent("c"),
        end("done"),
      ],
      edges: [
        edge("a", onDone),
        edge("a", onOther, "other"),
        edge("b", "done"),
        edge("c", "done"),
      ],
    });
    const old = forking("b", "c");
    expectValid(old);
    const finished = finishNode(begin(old), "a", "done", {});

    const run = go(accepted(finished, forking("c", "b")));

    expect(running(run)).toEqual(["b"]);
    expect(run.executions.map((e) => e.node)).toEqual(["a", "b"]);
    expect(run.executions.find((e) => e.node === "a")?.took).toEqual([
      { to: "b", on: "done" },
    ]);
  });

  it("runs a join that a new edge reaches from a running node", () => {
    const old: Graph = {
      start: "a",
      nodes: [
        agent("a", { outcomes: ["x", "y"] }),
        agent("b"),
        agent("c"),
        agent("j", { join: "all" }),
        end("done"),
      ],
      edges: [
        edge("a", "b", "x"),
        edge("b", "done"),
        edge("a", "c", "y"),
        edge("c", "j"),
        edge("j", "done"),
      ],
    };
    expectValid(old);
    let run = done(begin(old), "a", "x");

    run = done(accepted(run, added(old, [], [edge("b", "j")])), "b");

    expect(running(run)).toEqual(["j"]);
  });

  it("refuses another start", () => {
    const next: Graph = {
      start: "z",
      nodes: [agent("z"), ...line.nodes],
      edges: [edge("z", "a"), ...line.edges],
    };

    refused(begin(line), next, "graph", /start/i);
  });

  it("refuses another name for a reached end node", () => {
    const run = done(begin(twoEnds), "s");
    const next = changed(twoEnds, "early", { name: "sooner" });

    refused(run, next, "node early", /name/i);
  });

  const over = { parameter: "items" };
  const fanned = (forEach: Record<string, unknown>): Graph => ({
    ...changed(line, "b", { forEach }),
    parameters: ["items", "others"].map((name) => ({
      name,
      type: "list",
      description: "",
      required: false,
    })),
  });

  it.each([
    ["atOnce", { over, atOnce: 2 }],
    ["max", { over, max: 5 }],
    ["allowFailedItems", { over, allowFailedItems: true }],
    ["over", { over: { parameter: "others" } }],
  ])(
    "refuses another %s in the for_each of an active node, not its defaults written out",
    (_, forEach) => {
      const run = done(begin(fanned({ over })), "a");
      const written = { over, atOnce: 1, max: 20, allowFailedItems: false };

      expect(accepted(run, fanned(written)).revision).toBe(1);
      refused(run, fanned(forEach), "node b", /for_?each/i);
    },
  );

  it("goes on counting a loop edge that was removed and drawn again", () => {
    const without: Graph = changed(
      { ...looped, edges: [edge("a", "b"), edge("b", "done")] },
      "b",
      { outcomes: ["done"] },
    );
    const again = (run: WorkflowRun) =>
      done(done(run, "a"), "b", "again", { found: [], note: "n" });
    const times = (run: WorkflowRun) =>
      run.counts.find((c) => c.from === "b" && c.on === "again")?.times;

    let run = again(begin(looped));
    run = accepted(accepted(run, without), looped);
    expect(times(run)).toBe(1);
    run = again(run);
    expect(times(run)).toBe(2);
    run = again(run);

    expect(times(run)).toBe(2);
    expect(run.executions.filter((e) => e.node === "a")).toHaveLength(3);
    expect(isOver(run)).toBe(true);
  });
});

describe("raisedProblems and max_runs of a node that loop edges enter", () => {
  const limited = (graph: Graph, maxRuns?: number): Graph =>
    changed(graph, "a", { maxRuns });
  const noLoop: Graph = changed(
    { ...looped, edges: [edge("a", "b"), edge("b", "done")] },
    "b",
    { outcomes: ["done"] },
  );
  const twoLoops: Graph = changed(
    added(looped, [], [edge("b", "a", "redo", { maxTimes: 2 })]),
    "b",
    { outcomes: ["done", "again", "redo"] },
  );

  it("lets max_runs be left out when the last loop edge into the node goes", () => {
    expect(raisedProblems(limited(looped, 3), noLoop)).toEqual([]);
  });

  it("reports max_runs left out while a loop edge still enters", () => {
    expectValid(twoLoops);
    expectValid(looped);

    const found = raisedProblems(limited(twoLoops, 3), looped);

    expect(found.map((p) => p.at)).toEqual(["node a"]);
    expect(found[0]?.problem).toContain("`max_runs` from 3 to 10");
  });
});

describe("reviseRun and the default of an added parameter", () => {
  const withDefault = (
    graph: Graph,
    parameter: Pick<GraphParameter, "name" | "type" | "default">,
  ): Graph => ({
    ...graph,
    parameters: [{ description: "", required: false, ...parameter }],
  });
  const mode = { name: "mode", type: "text", default: "fast" } as const;

  it("puts it into the instructions unless a value is given", () => {
    const next = withDefault(
      changed(line, "b", { instructions: "Use {{mode}}." }),
      mode,
    );
    const read = (values: RunValues) => {
      const revised = accepted(begin(line), next, { values });
      const b = revised.graph.nodes.find((n) => n.id === "b");
      return b && instructionsOf(revised, b);
    };

    expect(read({ mode: "slow" })).toBe("Use slow.");
    expect(read({})).toBe("Use fast.");
  });

  it("is what a when reads", () => {
    const when = {
      op: "eq",
      ref: { parameter: "mode" },
      value: "fast",
    } as const;
    const next = withDefault(
      {
        start: "a",
        nodes: [agent("a"), agent("b"), agent("c"), end("done")],
        edges: [
          edge("a", "c", "done", { when }),
          edge("a", "b", "done", { else: true }),
          edge("b", "done"),
          edge("c", "done"),
        ],
      },
      mode,
    );

    const run = done(accepted(begin(line), next), "a");

    expect(running(run)).toEqual(["c"]);
  });

  it("is the list of a for_each", () => {
    const next = withDefault(
      changed(line, "b", { forEach: { over: { parameter: "items" } } }),
      { name: "items", type: "list", default: ["x", "y"] },
    );
    const run = done(accepted(begin(line), next), "a");

    const b = giveItems(run, "b").executions.find((e) => e.node === "b");

    expect(b?.items?.map((i) => i.item)).toEqual(["x", "y"]);
  });
});

describe("reviseRun and the cap on executions", () => {
  /** s forks to a, b and c, which meet at j; three nodes may run. */
  const threeWays: Graph = {
    start: "s",
    nodes: [
      agent("s"),
      agent("a"),
      agent("b"),
      agent("c"),
      agent("j", { join: "all" }),
      end("done"),
    ],
    edges: [
      edge("s", "a"),
      edge("s", "b"),
      edge("s", "c"),
      edge("a", "j"),
      edge("b", "j"),
      edge("c", "j"),
      edge("j", "done"),
    ],
    limits: { maxExecutions: 3 },
  };

  it("starts the node held back once the human raises the cap", () => {
    const capped = done(begin(threeWays), "s");
    const raised = { ...threeWays, limits: { maxExecutions: 10 } };

    let run = go(accepted(capped, raised, { by: "human" }));

    expect(running(run)).toEqual(["a", "b", "c"]);
    run = done(done(run, "a"), "b");
    expect(running(run)).toEqual(["c"]);
    run = done(run, "c");
    expect(running(run)).toEqual(["j"]);
    const j = run.executions.find((e) => e.node === "j");
    expect([...(j?.arrivedFrom ?? [])].sort()).toEqual(["a", "b", "c"]);
    expect(runResult(done(run, "j"))).toBe("success");
  });
});

describe("reviseRun and the marks of turned-away branches", () => {
  /** s forks to x and y; x leads to j only on pass, y always. */
  const meeting = (join: "all" | "some"): Graph => ({
    start: "s",
    nodes: [
      agent("s"),
      agent("x", { outcomes: ["pass", "fail"] }),
      agent("y"),
      agent("j", { join }),
      end("done"),
    ],
    edges: [
      edge("s", "x"),
      edge("s", "y"),
      edge("x", "j", "pass"),
      edge("x", "done", "fail"),
      edge("y", "j"),
      edge("j", "done"),
    ],
  });
  const mark = { at: "j", from: "x" };
  const turned = (g: Graph): WorkflowRun => {
    const run = done(done(begin(g), "s"), "x", "fail");
    expect(run.marks).toContainEqual(mark);
    return run;
  };

  it("keeps a mark whose path still exists, at a join that was all", () => {
    const next = added(
      {
        ...meeting("all"),
        edges: meeting("all").edges.filter((e) => e.from !== "j"),
      },
      [agent("after")],
      [edge("j", "after"), edge("after", "done")],
    );

    const revised = accepted(turned(meeting("all")), next);
    const run = done(revised, "y");

    expect(revised.marks).toContainEqual(mark);
    expect(run.dropped.map((d) => d.at)).toEqual(["j"]);
  });

  it("removes a mark at a node that was removed", () => {
    const next: Graph = {
      start: "s",
      nodes: meeting("all").nodes.filter((n) => n.id !== "j"),
      edges: [
        edge("s", "x"),
        edge("s", "y"),
        edge("x", "done", "pass"),
        edge("x", "done", "fail"),
        edge("y", "done"),
      ],
    };

    const revised = accepted(turned(meeting("all")), next);

    expect(revised.marks.filter((m) => m.at === "j")).toEqual([]);
  });

  it("removes a mark when no forward path is left to a join made some", () => {
    const old = meeting("all");
    const next: Graph = {
      ...meeting("some"),
      edges: old.edges.map((e) => (e.from === "x" ? { ...e, to: "done" } : e)),
    };

    const revised = accepted(turned(old), next);

    expect(revised.marks).not.toContainEqual(mark);
    expect(running(done(revised, "y"))).toEqual(["j"]);
  });

  it("keeps the marks that a dropped join made further on", () => {
    const all = meeting("all");
    const g: Graph = added(
      { ...all, edges: all.edges.filter((e) => e.from !== "j") },
      [agent("z"), agent("k", { join: "all" })],
      [edge("s", "z"), edge("j", "k"), edge("z", "k"), edge("k", "done")],
    );
    const dropped = done(turned(g), "y");
    const further = { at: "k", from: "y", via: "j" };
    expect(dropped.marks).toContainEqual(further);

    const revised = accepted(dropped, g);
    const run = done(revised, "z");

    expect(revised.marks).toContainEqual(further);
    expect(run.dropped.map((d) => d.at)).toEqual(["j", "k"]);
  });

  it("removes the marks at a node that was join some and becomes all", () => {
    const revised = accepted(turned(meeting("some")), meeting("all"));

    expect(revised.marks).not.toContainEqual(mark);
    expect(running(done(revised, "y"))).toEqual(["j"]);
  });

  it("keeps what a drop lost at a join that stops and starts being all", () => {
    const withZ = (join: "all" | "some"): Graph =>
      added(meeting(join), [agent("z")], [edge("s", "z"), edge("z", "done")]);
    const dropped = done(turned(withZ("all")), "y");
    const lost = { at: "j", from: "y", via: "j" };
    expect(dropped.marks).toContainEqual(lost);

    const revised = accepted(accepted(dropped, withZ("some")), withZ("all"));

    expect(revised.marks).toContainEqual(lost);
    expect(revised.marks).not.toContainEqual(mark);
  });

  it("removes the marks at a node without a join that becomes all", () => {
    const all = meeting("all");
    const old: Graph = changed(
      {
        ...all,
        edges: all.edges.map((e) => (e.from === "y" ? edge("y", "done") : e)),
      },
      "j",
      { join: undefined },
    );

    const revised = accepted(turned(old), all);

    expect(revised.marks).not.toContainEqual(mark);
    expect(running(done(revised, "y"))).toEqual(["j"]);
  });

  /** s forks to x and y; x turns away from j on pass, to m and maybe n. */
  const aside = (second: "done" | "n"): Graph => {
    const two = { outcomes: ["pass", "fail"] };
    const further = second === "n";
    return {
      start: "s",
      nodes: [
        agent("s"),
        agent("x", two),
        agent("m", two),
        ...(further ? [agent("n", two)] : []),
        agent("y"),
        agent("j", { join: "all" }),
        end("done"),
      ],
      edges: [
        edge("s", "x"),
        edge("s", "y"),
        edge("x", "m", "pass"),
        edge("x", "j", "fail"),
        edge("m", second, "pass"),
        edge("m", "done", "fail"),
        ...(further
          ? [edge("n", "done", "pass"), edge("n", "done", "fail")]
          : []),
        edge("y", "j"),
        edge("j", "done"),
      ],
    };
  };
  /** `graph` with the fail edge of `from` drawn to j. */
  const failToJ = (graph: Graph, from: string): Graph => ({
    ...graph,
    edges: graph.edges.map((e) =>
      e.from === from && e.on === "fail" ? edge(from, "j", "fail") : e,
    ),
  });
  const wentAside = (graph: Graph): WorkflowRun => {
    expectValid(graph);
    const run = done(done(done(begin(graph), "s"), "x", "pass"), "m", "pass");
    expect(run.marks).toContainEqual(mark);
    return run;
  };

  it("keeps a mark when a taken edge leads there again but its work ended", () => {
    const old = aside("done");
    const run = wentAside(old);

    const revised = accepted(run, failToJ(old, "m"));
    const after = done(revised, "y");

    expect(revised.marks).toContainEqual(mark);
    expect(after.executions.map((e) => e.node)).not.toContain("j");
    expect(after.dropped.map((d) => d.at)).toEqual(["j"]);
  });

  it("removes a mark when a taken edge leads there and its work still runs", () => {
    const old = aside("n");
    const run = wentAside(old);
    expect(running(run)).toEqual(["n", "y"]);

    const revised = accepted(run, failToJ(old, "n"));

    expect(revised.marks).not.toContainEqual(mark);
  });
});

describe("reviseRun and work on its way to a join: all", () => {
  const passing = (id: string, extra: Parameters<typeof agent>[1] = {}) =>
    agent(id, { outcomes: ["pass"], ...extra });

  /** s forks to a and j; a leads to j through x on pass, directly on fail. */
  const through = (join: "all" | "some" = "all"): Graph => ({
    start: "s",
    nodes: [
      passing("s"),
      agent("a", { outcomes: ["pass", "fail"] }),
      passing("x"),
      passing("j", { join }),
      end("ok"),
    ],
    edges: [
      edge("s", "a", "pass"),
      edge("s", "j", "pass"),
      edge("a", "x", "pass"),
      edge("a", "j", "fail"),
      edge("x", "j", "pass"),
      edge("j", "ok", "pass"),
    ],
  });

  /** `graph` with x leading to `to` only. */
  const fromX = (graph: Graph, to: string): Graph => ({
    ...graph,
    edges: graph.edges.map((e) => (e.from === "x" ? edge("x", to, "pass") : e)),
  });

  /** `graph` where a goes to the end on fail, so only x leads it to j. */
  const onlyThroughX = (graph: Graph): Graph => ({
    ...graph,
    edges: graph.edges.map((e) =>
      e.from === "a" && e.on === "fail" ? edge("a", "ok", "fail") : e,
    ),
  });

  const passed = (graph: Graph): WorkflowRun => {
    expectValid(graph);
    return done(done(begin(graph), "s", "pass"), "a", "pass");
  };

  /** One problem at the join, naming every node in `cut` and both ways out. */
  function cutOff(
    run: WorkflowRun,
    graph: Graph,
    cut: string[],
    by: Revision["by"] = "agent",
  ): void {
    expectValid(graph);
    const found = problemsOf(run, graph, { by });
    expect(found.map((p) => p.at)).toEqual(["node j"]);
    for (const node of ["j", "some", ...cut]) {
      expect(found[0]?.problem).toContain(`\`${node}\``);
    }
    expect(found[0]?.problem).toContain("keep a way");
  }

  it.each(["agent", "human"] as const)(
    "refuses the %s who draws a running node past the join",
    (by) => {
      const run = passed(through());
      expect(running(run)).toEqual(["x"]);

      cutOff(run, fromX(through(), "ok"), ["x"], by);
    },
  );

  it("refuses to cut a running node's way by removing a node that has not run", () => {
    const base = through();
    const long: Graph = {
      ...base,
      nodes: [...base.nodes, passing("y")],
      edges: [
        ...base.edges.filter((e) => !(e.from === "a" && e.on === "pass")),
        edge("a", "y", "pass"),
        edge("y", "x", "pass"),
      ],
    };
    const next: Graph = {
      ...long,
      nodes: long.nodes.filter((n) => n.id !== "x"),
      edges: [
        ...long.edges.filter((e) => e.from !== "x" && e.from !== "y"),
        edge("y", "ok", "pass"),
      ],
    };
    const run = passed(long);
    expect(running(run)).toEqual(["y"]);

    cutOff(run, next, ["y"]);
  });

  it("lets the way of a node be cut that has not run and has no arrival", () => {
    const old: Graph = {
      start: "s",
      nodes: [
        passing("s"),
        passing("a"),
        passing("y"),
        passing("j", { join: "all" }),
        end("ok"),
      ],
      edges: [
        edge("s", "a", "pass"),
        edge("s", "j", "pass"),
        edge("a", "y", "pass"),
        edge("a", "j", "pass"),
        edge("y", "j", "pass"),
        edge("j", "ok", "pass"),
      ],
    };
    expectValid(old);
    const run = done(begin(old), "s", "pass");
    const next: Graph = {
      ...old,
      edges: old.edges.map((e) =>
        e.from === "y" ? edge("y", "ok", "pass") : e,
      ),
    };

    const revised = accepted(run, next);

    expect(revised.revision).toBe(1);
  });

  it("lets a way to the join be cut when the join is made some", () => {
    const run = passed(through());

    const revised = accepted(run, fromX(through("some"), "ok"));

    expect(revised.revision).toBe(1);
  });

  it("lets a way to the join be drawn through another node", () => {
    const run = passed(through());
    const next = added(
      fromX(through(), "z"),
      [passing("z")],
      [edge("z", "j", "pass")],
    );

    const revised = accepted(run, next);

    expect(revised.revision).toBe(1);
  });

  it("refuses to cut a way though other work already arrived at the join", () => {
    const old = added(through(), [], [edge("a", "j", "pass")]);
    const run = passed(old);
    expect(run.arrivals.map((a) => a.to)).toContain("j");

    cutOff(run, fromX(old, "ok"), ["x"]);
  });

  it("lets a way be cut to a join that only the revision makes all", () => {
    const run = passed(through("some"));

    const revised = accepted(run, fromX(through("all"), "ok"));

    expect(revised.revision).toBe(1);
  });

  it("refuses to cut the only way of a node that ran to the join", () => {
    const old = onlyThroughX(through());
    const run = passed(old);

    cutOff(run, fromX(old, "ok"), ["a", "x"]);
  });

  it("lets a way be cut on a branch that had already turned away", () => {
    // b keeps the join waiting after a turned away from it.
    const old = added(
      onlyThroughX(through()),
      [passing("b")],
      [edge("s", "b", "pass"), edge("b", "j", "pass")],
    );
    expectValid(old);
    const run = done(done(begin(old), "s", "pass"), "a", "fail");
    expect(run.marks).toContainEqual({ at: "j", from: "a" });

    const next = added(fromX(old, "ok"), [], [edge("a", "j", "pass")]);
    const revised = accepted(run, next);

    expect(revised.revision).toBe(1);
  });

  it("refuses to cut the way of a node that a new round runs again", () => {
    // A loop from l to a; c's way to j is cut while the second round runs it.
    // p keeps its own way by fail.
    const looping: Graph = {
      start: "s",
      nodes: [
        passing("s"),
        passing("q"),
        passing("a"),
        passing("m"),
        agent("p", { outcomes: ["pass", "fail"] }),
        passing("c"),
        agent("l", { outcomes: ["again"] }),
        passing("j", { join: "all" }),
        end("ok"),
      ],
      edges: [
        edge("s", "q", "pass"),
        edge("s", "a", "pass"),
        edge("q", "j", "pass"),
        edge("a", "p", "pass"),
        edge("a", "m", "pass"),
        edge("m", "j", "pass"),
        edge("p", "c", "pass"),
        edge("p", "j", "fail"),
        edge("c", "j", "pass"),
        edge("c", "l", "pass"),
        edge("l", "a", "again", { maxTimes: 1 }),
        edge("l", "ok", "exhausted"),
        edge("j", "ok", "pass"),
      ],
    };
    expectValid(looping);
    let run = done(begin(looping), "s", "pass");
    for (const node of ["a", "m", "p", "c"]) run = done(run, node, "pass");
    run = done(run, "l", "again");
    run = done(done(run, "a", "pass"), "p", "pass");
    expect(running(run)).toEqual(["c", "m", "q"]);
    const next: Graph = {
      ...looping,
      edges: looping.edges.filter((e) => e.from !== "c" || e.to !== "j"),
    };

    cutOff(run, next, ["c"]);
  });

  /** s forks to p and q; p leads to j on pass, and through n on fail. */
  const sidetracked = (
    nFail: "j" | "ok",
    join: "all" | "some" = "all",
  ): Graph => ({
    start: "s",
    nodes: [
      passing("s"),
      agent("p", { outcomes: ["pass", "fail"] }),
      agent("n", { outcomes: ["pass", "fail"] }),
      passing("q"),
      passing("j", { join }),
      end("ok"),
    ],
    edges: [
      edge("s", "p", "pass"),
      edge("s", "q", "pass"),
      edge("p", "j", "pass"),
      edge("p", "n", "fail"),
      edge("n", "ok", "pass"),
      edge("n", nFail, "fail"),
      edge("q", "j", "pass"),
      edge("j", "ok", "pass"),
    ],
  });

  const wentPast = (): WorkflowRun => {
    const old = sidetracked("j");
    expectValid(old);
    let run = done(done(begin(old), "s", "pass"), "p", "fail");
    run = done(run, "n", "pass");
    expect(running(run)).toEqual(["q"]);
    return run;
  };

  it("refuses to cut the way of a node that ran and took another edge", () => {
    cutOff(wentPast(), sidetracked("ok"), ["n"]);
  });

  it("starts a join made some with what came after an ended node's way is cut", () => {
    const revised = accepted(wentPast(), sidetracked("ok", "some"));

    const run = done(revised, "q", "pass");

    expect(running(run)).toEqual(["j"]);
    expect(run.executions.find((e) => e.node === "j")?.arrivedFrom).toEqual([
      "q",
    ]);
  });

  /** r and p meet at e, whose work reaches j through z; l sends back to r. */
  const detour = (zPass: "j" | "ok", join: "all" | "some" = "all"): Graph => {
    const two = { outcomes: ["pass", "fail"] };
    return {
      start: "s",
      nodes: [
        passing("s"),
        agent("r", two),
        agent("p", two),
        passing("q"),
        passing("e", { join: "some" }),
        agent("z", two),
        passing("x"),
        agent("l", two),
        passing("j", { join }),
        end("ok"),
      ],
      edges: [
        edge("s", "r", "pass"),
        edge("s", "p", "pass"),
        edge("s", "q", "pass"),
        edge("q", "j", "pass"),
        edge("r", "e", "pass"),
        edge("r", "x", "pass"),
        edge("r", "j", "pass"),
        edge("r", "j", "fail"),
        edge("p", "e", "pass"),
        edge("p", "j", "fail"),
        edge("e", "z", "pass"),
        edge("z", zPass, "pass"),
        edge("z", "ok", "fail"),
        edge("x", "l", "pass"),
        edge("l", "ok", "pass"),
        edge("l", "r", "fail", { maxTimes: 1 }),
        edge("l", "ok", "exhausted"),
        edge("j", "ok", "pass"),
      ],
    };
  };

  /** Up to the second execution of r, while q still runs. */
  const rAgain = (): WorkflowRun => {
    const old = detour("j");
    expectValid(old);
    let run = done(done(begin(old), "s", "pass"), "r", "pass");
    run = done(done(run, "p", "pass"), "e", "pass");
    run = done(done(run, "z", "fail"), "x", "pass");
    run = done(run, "l", "fail");
    expect(running(run)).toEqual(["q", "r"]);
    return run;
  };

  it("refuses to cut the way of work that a new round left behind", () => {
    cutOff(rAgain(), detour("ok"), ["e", "z"]);
  });

  it("starts a join made some after the way of work a round left is cut", () => {
    const revised = accepted(rAgain(), detour("ok", "some"));

    const run = done(done(revised, "q", "pass"), "r", "fail");

    expect(running(run)).toEqual(["j"]);
    expect(run.executions.find((e) => e.node === "j")?.arrivedFrom).toContain(
      "q",
    );
  });
});

describe("reviseRun and the default of a parameter the run had", () => {
  const mode: GraphParameter = {
    name: "mode",
    type: "text",
    description: "",
    required: false,
  };
  const taking = (extra: Partial<GraphParameter> = {}): Graph => ({
    ...line,
    parameters: [{ ...mode, ...extra }],
  });
  const required = taking({ required: true, default: "fast" });

  it("gives it to an optional parameter that is made required", () => {
    const revised = accepted(begin(taking()), required);

    expect(revised.parameters).toEqual({ mode: "fast" });
  });

  it("gives way to a value for a parameter that is made required", () => {
    const revised = accepted(begin(taking()), required, {
      values: { mode: "slow" },
    });

    expect(revised.parameters).toEqual({ mode: "slow" });
  });

  it("gives it to an optional parameter that only gains a default", () => {
    const revised = accepted(begin(taking()), taking({ default: "fast" }));

    expect(revised.parameters).toEqual({ mode: "fast" });
  });
});
