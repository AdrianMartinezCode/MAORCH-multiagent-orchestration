import { describe, expect, it } from "vitest";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import {
  type Graph,
  type GraphEdge,
  type GraphLimits,
  type GraphNode,
  type GraphOutput,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  countExecutions,
  executionsUsed,
  type RunResult,
  type RunValues,
  type WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import {
  type Decision,
  decideNode,
  holdNode,
  releaseNode,
} from "../../../src/features/workflows/domain/model/run-hold.ts";
import {
  isOver,
  runResult,
} from "../../../src/features/workflows/domain/model/run-result.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

type Extra = Partial<Omit<GraphEdge, "from" | "to" | "on">>;

function edge(
  from: string,
  to: string,
  on = "done",
  extra: Extra = {},
): GraphEdge {
  return { from, to, on, ...extra };
}

function loop(from: string, to: string, maxTimes = 2): GraphEdge {
  return edge(from, to, "fail", { maxTimes });
}

/** The ids that are end nodes, with their results. */
const ENDS: Readonly<Record<string, RunResult>> = {
  ok: "success",
  aside: "success",
  no: "failed",
  rejected: "failed",
  gaveUp: "failed",
  stuck: "failed",
  halt: "stopped",
};

type Options = {
  readonly nodes?: Record<
    string,
    {
      join?: "all" | "some";
      maxRuns?: number;
      outputs?: readonly GraphOutput[];
    }
  >;
  readonly limits?: GraphLimits;
};

/** Starts at the first of `ids`. */
function graph(
  ids: string,
  edges: readonly GraphEdge[],
  { nodes = {}, limits }: Options = {},
): Graph {
  const list = ids.split(" ").map((id): GraphNode => {
    const result = ENDS[id];
    if (result) return { id, kind: "end", name: id, result };
    return {
      id,
      kind: "agent",
      agent: OWNER,
      instructions: "",
      outcomes: ["done", "pass", "fail"],
      ...nodes[id],
    };
  });
  return {
    start: list[0]?.id ?? "",
    nodes: list,
    edges,
    ...(limits ? { limits } : {}),
  };
}

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

const begin = (g: Graph, parameters: RunValues = {}): WorkflowRun =>
  go(startRun(g, parameters));

const done = (
  run: WorkflowRun,
  node: string,
  outcome = "done",
  outputs: RunValues = {},
): WorkflowRun => go(finishNode(run, node, outcome, outputs));

const decide = (
  run: WorkflowRun,
  node: string,
  decision: Decision,
): WorkflowRun => go(decideNode(run, node, decision));

const inState = (run: WorkflowRun, state: "running" | "held"): string[] =>
  run.executions
    .filter((e) => e.state === state)
    .map((e) => e.node)
    .sort();

const running = (run: WorkflowRun) => inState(run, "running");

const ran = (run: WorkflowRun, node: string): number =>
  run.executions.filter((e) => e.node === node).length;

const line = graph("a b ok", [edge("a", "b"), edge("b", "ok")]);

/** `s` forks to `a` and `b`, which meet at `m`. */
function forkJoin(join: "all" | "some", extra: GraphEdge[] = []): Graph {
  return graph(
    "s a b m ok aside",
    [
      edge("s", "a"),
      edge("s", "b"),
      edge("a", "m"),
      edge("b", "m"),
      edge("m", "ok"),
      ...extra,
    ],
    { nodes: { m: { join } } },
  );
}

const reviewFix = (maxTimes: number, maxRuns?: number): Graph =>
  graph(
    "build review fix ok gaveUp",
    [
      edge("build", "review"),
      edge("review", "ok", "pass"),
      loop("review", "fix", maxTimes),
      edge("review", "gaveUp", "exhausted"),
      edge("fix", "review"),
    ],
    maxRuns ? { nodes: { fix: { maxRuns } } } : {},
  );

describe("startRun and startDue", () => {
  it("begins with one arrival at the start and starts it", () => {
    const fresh = startRun(line, {});
    expect(fresh.arrivals).toEqual([{ to: "a", loop: false }]);
    expect(fresh.executions).toEqual([]);

    const { run, started, dropped } = startDue(fresh);
    expect(started).toEqual([{ node: "a", number: 1 }]);
    expect(dropped).toEqual([]);
    expect(run.arrivals).toEqual([]);
    expect(running(run)).toEqual(["a"]);
  });

  it("runs a line to its end, which gets no execution", () => {
    let run = done(begin(line), "a");
    expect(running(run)).toEqual(["b"]);
    expect(run.executions[0]).toMatchObject({
      node: "a",
      number: 1,
      state: "ended",
      outcome: "done",
    });

    run = done(run, "b");
    expect(run.executions.map((e) => e.node)).toEqual(["a", "b"]);
    expect(run.ends).toEqual(["ok"]);
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe("success");
  });

  it("does not change the run it is given", () => {
    const run = finishNode(begin(line), "a", "done");
    const copy = structuredClone(run);
    startDue(run);
    expect(run).toEqual(copy);
  });
});

describe("isOver and runResult", () => {
  it("is not over while an arrival waits or a node runs or is held", () => {
    const fresh = startRun(line, {});
    const started = go(fresh);
    const held = holdNode(started, "a", "answer");
    for (const run of [fresh, started, held]) {
      expect(isOver(run)).toBe(false);
      expect(runResult(run)).toBeUndefined();
    }
  });

  it.each([
    ["ok halt", "stopped"],
    ["ok halt no", "failed"],
  ])("gives the worst of the ends %s", (ends, result) => {
    const ids = ends.split(" ");
    const run = done(
      begin(
        graph(
          `a ${ends}`,
          ids.map((id) => edge("a", id)),
        ),
      ),
      "a",
    );
    expect([...run.ends].sort()).toEqual([...ids].sort());
    expect(runResult(run)).toBe(result);
  });

  it("is stopped when every join dropped and no end was reached", () => {
    const crossed = graph(
      "s a b m n ok",
      [
        edge("s", "a"),
        edge("s", "b"),
        edge("a", "m", "pass"),
        edge("a", "n", "fail"),
        edge("b", "n", "pass"),
        edge("b", "m", "fail"),
        edge("m", "ok"),
        edge("n", "ok"),
      ],
      { nodes: { m: { join: "all" }, n: { join: "all" } } },
    );
    const run = done(done(done(begin(crossed), "s"), "a", "pass"), "b", "pass");
    expect(run.dropped.map((d) => d.at).sort()).toEqual(["m", "n"]);
    expect(run.ends).toEqual([]);
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe("stopped");
  });
});

describe("joins", () => {
  it("forks, and joins once when both branches arrived", () => {
    let run = done(begin(forkJoin("all")), "s");
    expect(running(run)).toEqual(["a", "b"]);
    run = done(run, "a");
    expect(running(run)).toEqual(["b"]);
    run = done(run, "b");
    expect(running(run)).toEqual(["m"]);
    expect(ran(run, "m")).toBe(1);
    expect(run.arrivals).toEqual([]);
  });

  it("starts a join some with what came when a branch turned away", () => {
    const g = forkJoin("some", [edge("b", "aside", "fail")]);
    const run = done(done(done(begin(g), "s"), "a"), "b", "fail");
    expect(running(run)).toEqual(["m"]);
    expect(run.dropped).toEqual([]);
  });

  it("drops the arrivals of a join all when a branch turned away", () => {
    const g = forkJoin("all", [edge("b", "aside", "fail")]);
    const before = done(done(begin(g), "s"), "a");
    const step = startDue(finishNode(before, "b", "fail"));
    const drop = { at: "m", arrivedFrom: ["a"], turnedAway: ["b"] };
    expect(step.dropped).toEqual([drop]);
    expect(step.run.dropped).toEqual([drop]);
    expect(step.run.arrivals).toEqual([]);
    expect(ran(step.run, "m")).toBe(0);
  });

  it("does not wait for a branch that never started", () => {
    const g = graph(
      "s a b m ok",
      [
        edge("s", "a"),
        edge("s", "b", "fail"),
        edge("a", "m"),
        edge("b", "m"),
        edge("m", "ok"),
      ],
      { nodes: { m: { join: "all" } } },
    );
    expect(running(done(done(begin(g), "s"), "a"))).toEqual(["m"]);
  });

  const rejected = graph(
    "build r1 r2 merge ok rejected",
    [
      edge("build", "r1"),
      edge("build", "r2"),
      edge("r1", "merge", "pass"),
      edge("r2", "merge", "pass"),
      edge("r2", "rejected", "fail"),
      edge("merge", "ok"),
    ],
    { nodes: { merge: { join: "all" } } },
  );

  it.each([
    ["r1", "r2"],
    ["r2", "r1"],
  ])(
    "a join whose branch was rejected does not start (%s ends first)",
    (first, second) => {
      let run = done(begin(rejected), "build");
      const outcome = (node: string) => (node === "r1" ? "pass" : "fail");
      run = done(run, first, outcome(first));
      run = done(run, second, outcome(second));
      expect(ran(run, "merge")).toBe(0);
      expect(isOver(run)).toBe(true);
      expect(runResult(run)).toBe("failed");
    },
  );
});

describe("dropped joins", () => {
  const all = { join: "all" } as const;

  /** `a` and `b` meet at `t`; `b` may go by `c` instead. `t`, `c` meet at `m`. */
  const fork = (ids = "", extra: GraphEdge[] = []): Graph =>
    graph(
      `s a b c t m ${ids} ok`.replace("  ", " "),
      [
        edge("s", "a"),
        edge("s", "b"),
        edge("a", "t", "pass"),
        edge("b", "t", "pass"),
        edge("b", "c", "fail"),
        edge("c", "m", "pass"),
        edge("t", "m"),
        edge("m", "ok"),
        ...extra,
      ],
      { nodes: { t: all, m: all } },
    );

  const tDropped = (g: Graph): WorkflowRun =>
    done(done(done(begin(g), "s"), "a", "pass"), "b", "fail");

  const droppedAt = (run: WorkflowRun) => run.dropped.map((d) => d.at);

  it("a dropped join turns its branches away from later joins", () => {
    const run = done(tDropped(fork()), "c", "pass");
    expect(ran(run, "m")).toBe(0);
    expect(droppedAt(run)).toEqual(["t", "m"]);
    expect(runResult(run)).toBe("stopped");
  });

  it("...but not a branch that feeds the later join another way", () => {
    const g = fork("u", [edge("a", "u", "pass"), edge("u", "m")]);
    const run = done(done(tDropped(g), "c", "pass"), "u");
    expect(droppedAt(run)).toEqual(["t"]);
    expect(running(run)).toEqual(["m"]);
  });

  it("a later drop sees the edges that earlier drops lost", () => {
    const g = graph(
      "s a b c x y t u m ok",
      [
        edge("s", "a"),
        edge("s", "b"),
        edge("s", "c"),
        edge("a", "t", "pass"),
        edge("a", "u", "pass"),
        edge("b", "t", "pass"),
        edge("b", "x", "fail"),
        edge("c", "u", "pass"),
        edge("c", "y", "fail"),
        edge("t", "m"),
        edge("u", "m"),
        edge("x", "m"),
        edge("y", "m"),
        edge("m", "ok"),
      ],
      { nodes: { t: all, u: all, m: all } },
    );
    let run = done(done(begin(g), "s"), "a", "pass");
    run = done(done(run, "b", "fail"), "c", "fail");
    run = done(done(run, "x"), "y");
    expect(ran(run, "m")).toBe(0);
    expect(droppedAt(run)).toEqual(["t", "u", "m"]);
    expect(runResult(run)).toBe("stopped");
  });

  /** `w` is redone by the loop from `q`; `p` is not. */
  const redone = (extra: GraphEdge[], ids = ""): Graph =>
    graph(
      `s p r w q t ${ids} ok`.replace("  ", " "),
      [
        edge("s", "p"),
        edge("s", "r"),
        edge("p", "t", "pass"),
        edge("r", "w"),
        edge("w", "t", "pass"),
        edge("w", "q", "pass"),
        loop("q", "r"),
        edge("q", "ok", "exhausted"),
        edge("q", "ok", "pass"),
        ...extra,
      ],
      { nodes: { t: all, m: all } },
    );

  it("a branch that turned away stays away when the round is redone", () => {
    const g = redone([edge("p", "no", "fail"), edge("t", "ok")], "no");
    let run = done(done(begin(g), "s"), "p", "fail");
    run = done(done(run, "r"), "w", "pass");
    run = done(run, "q", "fail");
    run = done(done(run, "r"), "w", "pass");
    expect(ran(run, "w")).toBe(2);
    expect(ran(run, "t")).toBe(0);
    run = done(run, "q", "pass");
    expect(runResult(run)).toBe("failed");
  });

  it("a mark of a dropped join goes when the join runs", () => {
    const g = redone(
      [edge("w", "q", "fail"), edge("t", "m"), edge("m", "ok")],
      "m",
    );
    let run = done(done(begin(g), "s"), "p", "pass");
    run = done(done(run, "r"), "w", "fail");
    expect(droppedAt(run)).toEqual(["t"]);
    expect(run.marks).toContainEqual({ at: "m", from: "p", via: "t" });

    run = done(run, "q", "fail");
    run = done(done(run, "r"), "w", "pass");
    expect(running(run)).toEqual(["q", "t"]);
    expect(run.marks.filter((m) => m.via === "t")).toEqual([]);
    run = done(run, "t");
    expect(running(run)).toEqual(["m", "q"]);
  });
});

describe("loops", () => {
  it("records the exhausted edge as the one the node took", () => {
    let run = done(begin(reviewFix(1)), "build");
    run = done(done(run, "review", "fail"), "fix");
    run = done(run, "review", "fail");
    expect(run.executions.at(-1)?.took).toEqual([
      { to: "gaveUp", on: "exhausted" },
    ]);
  });

  it("goes round a review loop and leaves by its exhausted edge", () => {
    let run = done(begin(reviewFix(2)), "build");
    for (let round = 0; round < 2; round++) {
      run = done(run, "review", "fail");
      expect(running(run)).toEqual(["fix"]);
      run = done(run, "fix");
    }
    run = done(run, "review", "fail");
    expect(ran(run, "review")).toBe(3);
    expect(ran(run, "fix")).toBe(2);
    expect(run.counts).toContainEqual({
      from: "review",
      to: "fix",
      on: "fail",
      times: 2,
    });
    expect(run.ends).toEqual(["gaveUp"]);
    expect(runResult(run)).toBe("failed");
  });

  it("never resets the count of a loop inside a loop", () => {
    const nested = graph("a b c d ok", [
      edge("a", "b"),
      edge("b", "c"),
      edge("c", "d"),
      loop("c", "b"),
      edge("c", OWNER, "exhausted"),
      edge("d", "ok"),
      loop("d", "a"),
      edge("d", OWNER, "exhausted"),
    ]);
    let run = done(begin(nested), "a");
    for (let round = 0; round < 2; round++) {
      run = done(done(run, "b"), "c", "fail");
    }
    run = done(done(run, "b"), "c");
    run = done(run, "d", "fail");
    run = done(done(run, "a"), "b");
    run = done(run, "c", "fail");
    expect(inState(run, "held")).toEqual(["c"]);
    expect(run.counts).toContainEqual({
      from: "c",
      to: "b",
      on: "fail",
      times: 2,
    });
  });

  it("takes the exhausted edge when the target has its maxRuns", () => {
    let run = done(begin(reviewFix(5, 1)), "build");
    run = done(done(run, "review", "fail"), "fix");
    run = done(run, "review", "fail");
    expect(ran(run, "fix")).toBe(1);
    expect(run.ends).toEqual(["gaveUp"]);
  });

  it("runs a node at most 10 times by default", () => {
    const again = graph("a ok gaveUp", [
      edge("a", "ok"),
      loop("a", "a", 10),
      edge("a", "gaveUp", "exhausted"),
    ]);
    let run = begin(again);
    for (let i = 0; i < 10; i++) run = done(run, "a", "fail");
    expect(ran(run, "a")).toBe(10);
    expect(run.ends).toEqual(["gaveUp"]);
  });

  const findings = graph(
    "build review fix ok stuck",
    [
      edge("build", "review"),
      edge("review", "ok", "pass"),
      loop("review", "fix", 5),
      edge("review", "stuck", "unchanged", { output: "findings" }),
      edge("review", OWNER, "exhausted"),
      edge("fix", "review"),
    ],
    { nodes: { review: { outputs: [{ name: "findings", type: "list" }] } } },
  );

  function twoReviews(first: string[], second: string[]): WorkflowRun {
    let run = done(begin(findings), "build");
    run = done(run, "review", "fail", { findings: first });
    run = done(run, "fix");
    return done(run, "review", "fail", { findings: second });
  }

  it("takes the unchanged edge when the findings are the same", () => {
    const run = twoReviews(
      ["Null check missing.", "No tests"],
      ["no tests!", "null  check missing"],
    );
    expect(run.ends).toEqual(["stuck"]);
    expect(ran(run, "fix")).toBe(1);
  });

  it("records the unchanged edge as the one the node took", () => {
    const run = twoReviews(["No tests"], ["No tests"]);
    expect(run.executions.at(-1)?.took).toEqual([
      { to: "stuck", on: "unchanged" },
    ]);
  });

  it("loops again when the findings differ", () => {
    const run = twoReviews(["Null check missing"], ["No tests"]);
    expect(run.ends).toEqual([]);
    expect(running(run)).toEqual(["fix"]);
  });

  const twoChecks = graph(
    "build a b fix m ok aside",
    [
      edge("build", "a"),
      edge("build", "b"),
      edge("fix", "a"),
      edge("fix", "b"),
      edge("a", "m", "pass"),
      edge("a", "aside", "fail"),
      edge("b", "m", "pass"),
      loop("b", "fix", 1),
      edge("b", OWNER, "exhausted"),
      edge("m", "ok"),
    ],
    { nodes: { m: { join: "all" } } },
  );

  it("waits to start a loop while a node ahead of it runs", () => {
    const run = done(done(begin(twoChecks), "build"), "b", "fail");
    expect(running(run)).toEqual(["a"]);
    expect(running(done(run, "a", "pass"))).toEqual(["fix"]);
  });

  it("forgets a branch turned away in an earlier round", () => {
    let run = done(begin(twoChecks), "build");
    run = done(done(run, "a", "fail"), "b", "fail");
    expect(running(run)).toEqual(["fix"]);
    expect(run.marks).toEqual([]);
    run = done(done(done(run, "fix"), "a", "pass"), "b", "pass");
    expect(running(run)).toEqual(["m"]);
  });

  it("an exhausted arrival of an earlier round does not survive", () => {
    const g = graph(
      "build r1 r2 fix merge ok",
      [
        edge("build", "r1"),
        edge("build", "r2"),
        edge("fix", "r1"),
        edge("fix", "r2"),
        loop("r1", "fix", 1),
        edge("r1", "merge", "exhausted"),
        loop("r2", "fix", 2),
        edge("r2", OWNER, "exhausted"),
        edge("r1", "merge", "pass"),
        edge("r2", "merge", "pass"),
        edge("merge", "ok"),
      ],
      { nodes: { merge: { join: "all" } } },
    );
    let run = done(begin(g), "build");
    run = done(done(run, "r1", "fail"), "r2", "fail");
    run = done(run, "fix");
    run = done(done(run, "r1", "fail"), "r2", "fail");
    expect(running(run)).toEqual(["fix"]);
    expect(run.arrivals).toEqual([]);

    run = done(run, "fix");
    run = done(run, "r1", "pass");
    expect(running(run)).toEqual(["r2"]);
    run = done(run, "r2", "pass");
    expect(running(run)).toEqual(["merge"]);
    run = done(run, "merge");
    expect(runResult(run)).toBe("success");
  });
});

describe("choosing edges", () => {
  const byMode = graph("a fast slow", [
    edge("a", "fast", "done", {
      when: { op: "eq", ref: { parameter: "mode" }, value: "fast" },
    }),
    edge("a", "slow", "done", { else: true }),
  ]);

  it.each([
    ["fast", "fast"],
    ["careful", "slow"],
  ])("takes the when edge or else the else edge (mode %s)", (mode, to) => {
    const run = done(begin(byMode, { mode }), "a");
    expect(running(run)).toEqual([to]);
  });

  it("reads the latest outputs of a node in a when", () => {
    const g = graph(
      "a b empty full",
      [
        edge("a", "b"),
        loop("b", "a"),
        edge("b", OWNER, "exhausted"),
        edge("b", "empty", "done", {
          when: { op: "empty", ref: { node: "a", output: "items" } },
        }),
        edge("b", "full", "done", { else: true }),
      ],
      { nodes: { a: { outputs: [{ name: "items", type: "list" }] } } },
    );
    let run = done(begin(g), "a", "done", { items: ["x"] });
    run = done(run, "b", "fail");
    run = done(done(run, "a", "done", { items: [] }), "b");
    expect(running(run)).toEqual(["empty"]);
  });

  it("records a forward edge once the node ended, none while it runs", () => {
    let run = begin(line);
    expect(run.executions[0]?.took).toBeUndefined();
    run = done(run, "a");
    expect(run.executions.map((e) => e.took)).toEqual([
      [{ to: "b", on: "done" }],
      undefined,
    ]);
  });

  it("records the error edge as the one a failed node took", () => {
    const g = graph("a recover", [edge("a", "recover", "error")]);
    const run = go(failNode(begin(g), "a", "boom"));
    expect(run.executions[0]?.took).toEqual([{ to: "recover", on: "error" }]);
  });

  it("takes the error edges of a node that failed", () => {
    const g = graph("a recover ok", [
      edge("a", "ok"),
      edge("a", "recover", "error"),
      edge("recover", "ok"),
    ]);
    const run = go(failNode(begin(g), "a", "boom"));
    expect(running(run)).toEqual(["recover"]);
    expect(run.executions[0]).toMatchObject({ state: "ended", error: "boom" });
  });

  it.each([
    ["no error edge", []],
    ["an error edge to the owner", [edge("a", OWNER, "error")]],
  ])("holds for the owner a node that failed with %s", (_name, extra) => {
    const g = graph("a ok", [edge("a", "ok"), ...extra]);
    const run = go(failNode(begin(g), "a", "boom"));
    expect(run.executions).toMatchObject([
      { node: "a", state: "held", heldFor: "owner", error: "boom" },
    ]);
    expect(run.arrivals).toEqual([]);
    expect(isOver(run)).toBe(false);
  });

  it("applies nothing when one chosen edge goes to the owner", () => {
    const g = graph("a b", [edge("a", "b"), edge("a", OWNER)], {
      nodes: { a: { outputs: [{ name: "note", type: "text" }] } },
    });
    const run = done(begin(g), "a", "done", { note: "hi" });
    expect(run.executions).toMatchObject([
      {
        node: "a",
        state: "held",
        heldFor: "owner",
        outcome: "done",
        outputs: { note: "hi" },
      },
    ]);
    expect(run.arrivals).toEqual([]);
    expect(run.marks).toEqual([]);
    expect(run.counts).toEqual([]);
  });
});

describe("held nodes", () => {
  it.each(["answer", "approval"] as const)(
    "waits behind a node held for an %s until it is released",
    (reason) => {
      let run = done(begin(forkJoin("some")), "s");
      run = go(holdNode(run, "a", reason));
      expect(run.executions).toContainEqual(
        expect.objectContaining({
          node: "a",
          state: "held",
          heldFor: reason,
        }),
      );
      run = done(run, "b");
      expect(ran(run, "m")).toBe(0);

      run = go(releaseNode(run, "a"));
      expect(running(run)).toEqual(["a"]);
      expect(run.executions.find((e) => e.node === "a")?.heldFor).toBe(
        undefined,
      );
      expect(running(done(run, "a"))).toEqual(["m"]);
    },
  );
});

describe("decideNode", () => {
  const ask = graph("a b c", [
    edge("a", OWNER),
    edge("a", "b"),
    edge("a", "c"),
  ]);
  const asked = () => done(begin(ask), "a");

  it("takes every edge of the outcome the owner chose", () => {
    const run = decide(asked(), "a", { kind: "take", on: "done" });
    expect(running(run)).toEqual(["b", "c"]);
    expect(run.executions[0]).toMatchObject({ node: "a", state: "ended" });
    expect(run.counts).toEqual([
      { from: "a", to: "b", on: "done", times: 1 },
      { from: "a", to: "c", on: "done", times: 1 },
    ]);
  });

  it("records no take while held, then the edges of the outcome", () => {
    const held = asked();
    expect(held.executions[0]?.took).toBeUndefined();
    const run = decide(held, "a", { kind: "take", on: "done" });
    expect(run.executions[0]?.took).toEqual([
      { to: "b", on: "done" },
      { to: "c", on: "done" },
    ]);
  });

  it("starts both branches of a failed fork, which then meet", () => {
    const g = graph(
      "f a b t",
      [
        edge("f", "a", "pass"),
        edge("f", "b", "pass"),
        edge("a", "t"),
        edge("b", "t"),
      ],
      { nodes: { t: { join: "all" } } },
    );
    let run = go(failNode(begin(g), "f", "boom"));
    run = decide(run, "f", { kind: "take", on: "pass" });
    expect(running(run)).toEqual(["a", "b"]);
    expect(run.executions[0]?.took).toEqual([
      { to: "a", on: "pass" },
      { to: "b", on: "pass" },
    ]);
    run = done(run, "a");
    expect(running(run)).toEqual(["b"]);
    expect(running(done(run, "b"))).toEqual(["t"]);
  });

  it("takes the edges of an outcome except the one to the owner", () => {
    const g = graph("f a b", [
      edge("f", "a", "pass"),
      edge("f", "b", "pass"),
      edge("f", OWNER, "pass"),
    ]);
    const held = done(begin(g), "f", "pass");
    expect(inState(held, "held")).toEqual(["f"]);
    const run = decide(held, "f", { kind: "take", on: "pass" });
    expect(running(run)).toEqual(["a", "b"]);
    expect(run.executions[0]?.took).toEqual([
      { to: "a", on: "pass" },
      { to: "b", on: "pass" },
    ]);
  });

  it("refuses a spent loop edge, applies nothing and allows exhausted", () => {
    const g = graph("a b c", [
      loop("a", "a", 1),
      edge("a", "b", "fail"),
      edge("a", "c", "exhausted"),
      edge("a", OWNER, "exhausted"),
    ]);
    const held = done(done(begin(g), "a", "fail"), "a", "fail");
    const take = () => decideNode(held, "a", { kind: "take", on: "fail" });
    expect(take).toThrow(InvalidRunStepError);
    expect(take).toThrow(/max/i);
    const run = decide(held, "a", { kind: "take", on: "exhausted" });
    expect(running(run)).toContain("c");
    expect(run.executions.filter((e) => e.node === "a").at(-1)?.took).toEqual([
      { to: "c", on: "exhausted" },
    ]);
  });

  it("refuses outputs for a node that already returned some", () => {
    const asking = graph("a b c", ask.edges, {
      nodes: { a: { outputs: [{ name: "verdict", type: "text" }] } },
    });
    const held = done(begin(asking), "a", "done", { verdict: "yes" });
    expect(() =>
      decideNode(held, "a", {
        kind: "take",
        on: "done",
        outputs: { verdict: "no" },
      }),
    ).toThrow(InvalidRunStepError);
    const run = decide(held, "a", { kind: "take", on: "done" });
    expect(run.executions[0]?.outputs).toEqual({ verdict: "yes" });
  });

  it.each([
    ["yes", "b"],
    ["no", "c"],
  ])("chooses edges by the outputs the owner gave: %s", (verdict, next) => {
    const when = {
      op: "eq",
      ref: { node: "a", output: "verdict" },
      value: "yes",
    } as const;
    const g = graph(
      "a b c",
      [
        edge("a", "b", "done", { when }),
        edge("a", "c", "done", { else: true }),
      ],
      { nodes: { a: { outputs: [{ name: "verdict", type: "text" }] } } },
    );
    const held = go(failNode(begin(g), "a", "boom"));
    const run = decide(held, "a", {
      kind: "take",
      on: "done",
      outputs: { verdict },
    });
    expect(run.executions[0]?.outputs).toEqual({ verdict });
    expect(running(run)).toEqual([next]);
  });

  it("takes the error edges when the owner chooses error", () => {
    const g = graph("a b c", [
      edge("a", "b", "error"),
      edge("a", "c", "error"),
      edge("a", OWNER, "error"),
    ]);
    const held = go(failNode(begin(g), "a", "boom"));
    expect(inState(held, "held")).toEqual(["a"]);
    const run = decide(held, "a", { kind: "take", on: "error" });
    expect(running(run)).toEqual(["b", "c"]);
  });

  it("records that a skipped node took no edge", () => {
    const run = decide(asked(), "a", { kind: "skip" });
    expect(run.executions[0]?.took).toEqual([]);
  });

  it("records that an execution run again took no edge", () => {
    const run = decide(asked(), "a", { kind: "again" });
    expect(run.executions.map((e) => e.took)).toEqual([[], undefined]);
  });

  it("runs the node again as a new execution", () => {
    const run = decide(asked(), "a", { kind: "again" });
    expect(run.executions).toMatchObject([
      { node: "a", number: 1, state: "ended" },
      { node: "a", number: 2, state: "running" },
    ]);
  });

  it("skips the node, which turns away every node ahead of it", () => {
    let run = done(begin(forkJoin("all")), "s");
    run = done(go(failNode(run, "a", "boom")), "b");
    expect(ran(run, "m")).toBe(0);
    run = decide(run, "a", { kind: "skip" });
    expect(run.executions.find((e) => e.node === "a")?.state).toBe("ended");
    expect(run.dropped).toEqual([
      { at: "m", arrivedFrom: ["b"], turnedAway: ["a"] },
    ]);
    expect(ran(run, "m")).toBe(0);
  });

  it("ends the whole run when the owner says so", () => {
    const g = graph("s a b c m", [
      edge("s", "a"),
      edge("s", "b"),
      edge("s", "c"),
      edge("a", "m"),
      edge("b", "m"),
      edge("c", "m"),
    ]);
    let run = done(done(begin(g), "s"), "c");
    run = go(failNode(run, "a", "boom"));
    run = decide(run, "a", { kind: "end" });
    expect(run.executions.map((e) => e.state)).toEqual([
      "ended",
      "ended",
      "ended",
      "ended",
    ]);
    expect(run.arrivals).toEqual([]);
    expect(run.marks).toEqual([]);
    expect(run.stopped).toBe("owner");
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe("stopped");
  });
});

describe("refusals", () => {
  const started = () => begin(line);
  const owned = () => go(failNode(started(), "a", "boom"));

  it.each<[string, () => unknown]>([
    [
      "to finish a node that is not running",
      () => finishNode(started(), "b", "done"),
    ],
    [
      "an outcome the node does not have",
      () => finishNode(started(), "a", "maybe"),
    ],
    [
      "to finish a held node",
      () => finishNode(holdNode(started(), "a", "answer"), "a", "done"),
    ],
    [
      "to fail a node that is not running",
      () => failNode(started(), "b", "boom"),
    ],
    [
      "to hold a node that is not running",
      () => holdNode(started(), "b", "answer"),
    ],
    ["to release a running node", () => releaseNode(started(), "a")],
    ["to release a node that failed", () => releaseNode(owned(), "a")],
    [
      "to release a node that has an outcome",
      () => {
        const g = graph("a", [edge("a", OWNER)]);
        return releaseNode(done(begin(g), "a"), "a");
      },
    ],
    [
      "a decision on a running node",
      () => decideNode(started(), "a", { kind: "skip" }),
    ],
    [
      "a decision on a node that waits for an answer",
      () =>
        decideNode(holdNode(started(), "a", "answer"), "a", { kind: "skip" }),
    ],
    [
      "to take an outcome with no edge",
      () => decideNode(owned(), "a", { kind: "take", on: "pass" }),
    ],
    [
      "to take an outcome that only leads to the owner",
      () => {
        const g = graph("a", [edge("a", OWNER)]);
        const run = done(begin(g), "a");
        return decideNode(run, "a", { kind: "take", on: "done" });
      },
    ],
    [
      "to run a node again at its maxRuns",
      () => {
        const g = graph("a", [], { nodes: { a: { maxRuns: 1 } } });
        const run = go(failNode(begin(g), "a", "boom"));
        return decideNode(run, "a", { kind: "again" });
      },
    ],
    [
      "to run a node again at the cap of the run",
      () => {
        const g = graph("a", [], { limits: { maxExecutions: 1 } });
        const run = go(failNode(begin(g), "a", "boom"));
        return decideNode(run, "a", { kind: "again" });
      },
    ],
  ])("refuses %s", (_name, step) => {
    expect(step).toThrow(InvalidRunStepError);
  });
});

describe("caps", () => {
  const capped = (maxExecutions: number): Graph => ({
    ...line,
    limits: { maxExecutions },
  });

  it("keeps the arrival of a node past the cap and is over", () => {
    const run = done(begin(capped(1)), "a");
    expect(ran(run, "b")).toBe(0);
    expect(run.arrivals).toEqual([{ to: "b", from: "a", loop: false }]);
    expect(run.stopped).toBeUndefined();
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe("stopped");
  });

  it("does not start a join whose branch the cap holds back", () => {
    const g = graph(
      "s a b c j ok",
      [
        edge("s", "a"),
        edge("s", "b"),
        edge("s", "c"),
        edge("a", "j"),
        edge("b", "j"),
        edge("c", "j"),
        edge("j", "ok"),
      ],
      { nodes: { j: { join: "all" } }, limits: { maxExecutions: 3 } },
    );
    const run = done(done(done(begin(g), "s"), "a"), "b");
    expect(ran(run, "c")).toBe(0);
    expect(run.arrivals).toContainEqual({ to: "c", from: "s", loop: false });
    expect(ran(run, "j")).toBe(0);
    expect(run.stopped).toBeUndefined();
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe("stopped");
  });

  it.each([
    ["ok", "stopped"],
    ["no", "failed"],
  ])("reaches the end %s past a node held back, and is %s", (last, result) => {
    const g = graph(
      `s a b c ${last}`,
      [
        edge("s", "a"),
        edge("s", "b"),
        edge("a", last),
        edge("b", "c"),
        edge("c", last),
      ],
      { limits: { maxExecutions: 3 } },
    );
    const run = done(done(done(begin(g), "s"), "b"), "a");
    expect(run.arrivals).toEqual([{ to: "c", from: "b", loop: false }]);
    expect(run.ends).toEqual([last]);
    expect(isOver(run)).toBe(true);
    expect(runResult(run)).toBe(result);
  });

  it("adds up the executions counted elsewhere", () => {
    const run = countExecutions(countExecutions(begin(line), 2), 3);
    expect(executionsUsed(run)).toBe(6);
  });

  it("holds a node back at the cap with the executions counted", () => {
    const run = done(countExecutions(begin(capped(2)), 1), "a");
    expect(ran(run, "b")).toBe(0);
    expect(run.arrivals).toEqual([{ to: "b", from: "a", loop: false }]);
    expect(runResult(run)).toBe("stopped");
  });

  it.each([0, -1, 1.5, Number.NaN])("refuses to count %s executions", (n) => {
    const run = begin(line);
    expect(() => countExecutions(run, n)).toThrow(InvalidRunStepError);
  });

  it("still reaches an end once the cap is used up", () => {
    const run = done(done(begin(capped(2)), "a"), "b");
    expect(run.ends).toEqual(["ok"]);
    expect(run.stopped).toBeUndefined();
    expect(runResult(run)).toBe("success");
  });

  it("never passes 100 executions, whatever the graph allows", () => {
    const ids = Array.from({ length: 11 }, (_, i) => `n${i}`);
    const edges = ids.flatMap((id, i) => {
      const next = ids[i + 1] ?? "ok";
      return [loop(id, id, 10), edge(id, next, "exhausted")];
    });
    const g = graph(`${ids.join(" ")} ok`, edges, {
      limits: { maxExecutions: 500 },
    });
    let run = begin(g);
    for (let i = 0; i < 120 && !isOver(run); i++) {
      run = done(run, running(run)[0] ?? "", "fail");
    }
    expect(run.executions).toHaveLength(100);
    expect(run.arrivals).toHaveLength(1);
    expect(run.stopped).toBeUndefined();
    expect(runResult(run)).toBe("stopped");
  });
});
