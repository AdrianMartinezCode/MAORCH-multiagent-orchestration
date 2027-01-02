import { describe, expect, it } from "vitest";
import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import type { WorkflowRun } from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import { decideNode } from "../../../src/features/workflows/domain/model/run-hold.ts";
import { runResult } from "../../../src/features/workflows/domain/model/run-result.ts";
import { reviseRun } from "../../../src/features/workflows/domain/model/run-revision.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { expectValid } from "./support/check.ts";
import { known } from "./support/graphs.ts";

function edge(from: string, to: string, on = "done"): GraphEdge {
  return { from, to, on };
}

function loop(from: string, to: string): GraphEdge {
  return { from, to, on: "fail", maxTimes: 2 };
}

/** A loop edge on `fail` that may be taken `maxTimes` times. */
function bounded(from: string, to: string, maxTimes: number): GraphEdge {
  return { from, to, on: "fail", maxTimes };
}

type Nodes = Record<string, { join?: "all" | "some"; outcomes?: string[] }>;

/** Starts at the first of `ids`; `ok` and `no` are the end nodes. */
function graph(
  ids: string,
  edges: readonly GraphEdge[],
  nodes: Nodes = {},
): Graph {
  const list = ids.split(" ").map((id): GraphNode => {
    if (id === "ok") return { id, kind: "end", name: id, result: "success" };
    if (id === "no") return { id, kind: "end", name: id, result: "failed" };
    return {
      id,
      kind: "agent",
      agent: OWNER,
      instructions: "",
      outcomes: ["done", "pass", "fail"],
      ...nodes[id],
    };
  });
  return { start: list[0]?.id ?? "", nodes: list, edges };
}

const go = (run: WorkflowRun): WorkflowRun => startDue(run).run;

const begin = (g: Graph): WorkflowRun => go(startRun(g, {}));

const done = (run: WorkflowRun, node: string, outcome = "done"): WorkflowRun =>
  go(finishNode(run, node, outcome));

const running = (run: WorkflowRun): string[] =>
  run.executions
    .filter((e) => e.state === "running")
    .map((e) => e.node)
    .sort();

const ran = (run: WorkflowRun, node: string): number =>
  run.executions.filter((e) => e.node === node).length;

const senders = (run: WorkflowRun, node: string): string[] | undefined => {
  const last = run.executions.findLast((e) => e.node === node);
  return last?.arrivedFrom && [...last.arrivedFrom].sort();
};

/** `p` and `a` go into `b`; `b` may send the work back to `a`. */
function rejectedWork(ids: string, extra: GraphEdge[] = []): Graph {
  return graph(
    `s p r a b c ${ids}t ok`,
    [
      edge("s", "p"),
      edge("s", "r"),
      edge("p", "b"),
      edge("r", "a"),
      edge("a", "b", "pass"),
      edge("a", "t", "fail"),
      edge("b", "t", "pass"),
      edge("b", "c", "fail"),
      loop("c", "a"),
      edge("t", "ok"),
      ...extra,
    ],
    { t: { join: "all" } },
  );
}

/** Up to the second execution of `a`, after `b` rejected the first round. */
function secondRound(g: Graph): WorkflowRun {
  let run = done(done(done(begin(g), "s"), "p"), "r");
  run = done(run, "a", "pass");
  run = done(run, "b", "fail");
  return done(run, "c", "fail");
}

describe("a new round", () => {
  it("does not forget work that went into a rejected node", () => {
    const run = done(secondRound(rejectedWork("")), "a", "fail");
    expect(ran(run, "t")).toBe(0);
    expect(run.dropped.map((d) => d.at)).toEqual(["t"]);
    expect(runResult(run)).toBe("stopped");
  });

  it("turns nobody away who has another way to the join", () => {
    const g = rejectedWork("u ", [edge("p", "u"), edge("u", "t")]);
    let run = secondRound(g);
    expect(senders(run, "b")).toEqual(["a", "p"]);
    run = done(done(run, "a", "fail"), "u");
    expect(running(run)).toEqual(["t"]);
    expect(senders(run, "t")).toEqual(["a", "u"]);
  });

  it("starts the join when triage asks for the small way the second time", () => {
    const g = graph(
      "triage r1 r2 fix t ok",
      [
        edge("triage", "r1", "big"),
        edge("triage", "r2", "big"),
        edge("triage", "t", "small"),
        edge("r1", "t", "pass"),
        edge("r2", "t", "pass"),
        edge("r1", "fix", "fail"),
        loop("fix", "triage"),
        edge("t", "ok"),
      ],
      { triage: { outcomes: ["big", "small"] }, t: { join: "all" } },
    );
    let run = done(begin(g), "triage", "big");
    run = done(done(run, "r2", "pass"), "r1", "fail");
    run = done(run, "fix", "fail");
    run = done(run, "triage", "small");
    expect(running(run)).toEqual(["t"]);
    expect(senders(run, "t")).toEqual(["triage"]);
  });

  it("removes the mark when the rejected node runs again", () => {
    let run = secondRound(rejectedWork(""));
    expect(run.marks).toContainEqual({ at: "t", from: "p", via: "b" });
    run = done(run, "a", "pass");
    expect(ran(run, "b")).toBe(2);
    expect(run.marks.filter((m) => m.via === "b")).toEqual([]);
    run = done(run, "b", "pass");
    expect(running(run)).toEqual(["t"]);
  });
});

describe("work lost further back than the rejected node", () => {
  /** `n0` also goes into `n3`, which the loop from `n5` to `n2` leads to. */
  const sideDoorIntoALoop = graph(
    "n0 n1 n2 n3 n4 n5 ok no",
    [
      edge("n0", "n5", "fail"),
      edge("n0", "n3", "fail"),
      bounded("n5", "n2", 2),
      edge("n5", "ok", "exhausted"),
      bounded("n2", "n2", 1),
      edge("n2", "n4", "exhausted"),
      edge("n2", "n3", "pass"),
      bounded("n3", "n3", 2),
      edge("n3", "no", "exhausted"),
      edge("n3", "n4", "pass"),
      edge("n4", "n5", "pass"),
    ],
    { n4: { join: "all" } },
  );

  it("does not start the join of sideDoorIntoALoop without n0's work", () => {
    let run = done(begin(sideDoorIntoALoop), "n0", "fail");
    for (let i = 0; i < 3; i++) run = done(run, "n3", "fail");
    run = done(run, "n5", "fail");
    const { marks } = run;
    run = done(done(run, "n2", "fail"), "n2", "fail");
    expect(ran(run, "n4")).toBe(0);
    expect(marks).toContainEqual({ at: "n4", from: "n0", via: "n3" });
  });

  /** `p` and `a` go into `e`, whose work reaches `t` directly or through `n`. */
  const twoSteps = graph(
    "s p r a e n c t ok",
    [
      edge("s", "p"),
      edge("s", "r"),
      edge("p", "e"),
      edge("r", "a"),
      edge("a", "e", "pass"),
      edge("a", "t", "fail"),
      edge("e", "n"),
      edge("e", "t", "pass"),
      edge("n", "t", "pass"),
      edge("n", "c", "fail"),
      loop("c", "a"),
      edge("t", "ok"),
    ],
    { t: { join: "all" }, e: { join: "some" } },
  );

  /** Up to the second execution of `a`, after `n` rejected the first round. */
  const rejectedByN = (g: Graph = twoSteps): WorkflowRun => {
    let run = done(done(done(begin(g), "s"), "p"), "r");
    run = done(done(run, "a", "pass"), "e");
    return done(done(run, "n", "fail"), "c", "fail");
  };

  it("marks work that went into the node that started the rejected one", () => {
    let run = rejectedByN();
    expect(run.marks).toContainEqual({ at: "t", from: "p", via: "e" });
    run = done(done(run, "a", "pass"), "e", "pass");
    expect(running(run)).toEqual(["t"]);
    expect(senders(run, "t")).toEqual(["e"]);
    expect(ran(run, "n")).toBe(1);
    expect(run.marks.filter((m) => m.via === "e")).toEqual([]);
  });

  it("drops the join when the node that took the work does not run again", () => {
    const run = done(rejectedByN(), "a", "fail");
    expect(ran(run, "t")).toBe(0);
    expect(run.dropped.map((d) => d.at)).toEqual(["t"]);
    expect(runResult(run)).toBe("stopped");
  });

  /** `twoSteps` as a revision accepts it: only outcomes that have an edge. */
  const checkedTwoSteps: Graph = {
    ...twoSteps,
    nodes: twoSteps.nodes.map((n) => {
      if (n.kind === "end") return n;
      const own = twoSteps.edges.filter((e) => e.from === n.id);
      return { ...n, outcomes: [...new Set(own.map((e) => e.on))] };
    }),
    edges: [...twoSteps.edges, edge("c", "ok", "exhausted")],
  };

  it("still drops the join after a revision that changes nothing", () => {
    const run = rejectedByN(checkedTwoSteps);
    const revised = reviseRun(run, run.graph, {
      by: "agent",
      reason: "the same again",
      known,
    });
    if ("problems" in revised) {
      throw new Error(`refused: ${JSON.stringify(revised.problems)}`);
    }

    const after = done(revised.run, "a", "fail");

    expect(ran(after, "t")).toBe(0);
    expect(after.dropped.map((d) => d.at)).toEqual(["t"]);
  });

  /** As `twoSteps`, but `e` forks into `n1` and `n2`, which both may reject. */
  const twoRejects = graph(
    "s p r a e n1 n2 c d t ok",
    [
      edge("s", "p"),
      edge("s", "r"),
      edge("p", "e"),
      edge("r", "a"),
      edge("a", "e", "pass"),
      edge("a", "t", "fail"),
      edge("e", "n1"),
      edge("e", "n2"),
      edge("e", "t", "pass"),
      edge("n1", "t", "pass"),
      edge("n2", "t", "pass"),
      edge("n1", "c", "fail"),
      edge("n2", "d", "fail"),
      loop("c", "a"),
      edge("d", "ok"),
      edge("t", "ok"),
    ],
    { t: { join: "all" }, e: { join: "some" } },
  );

  it("marks once the work that two rejected nodes trace back to", () => {
    let run = done(done(done(begin(twoRejects), "s"), "p"), "r");
    run = done(done(run, "a", "pass"), "e");
    run = done(done(run, "n2", "fail"), "n1", "fail");
    run = done(done(run, "d", "pass"), "c", "fail");
    expect(ran(run, "a")).toBe(2);
    expect(
      run.marks.filter((m) => m.at === "t" && m.from === "p" && m.via === "e"),
    ).toEqual([{ at: "t", from: "p", via: "e" }]);
  });

  /** `p` and `l` go into `e`; `c` sends what `e` rejects back to `l`. */
  const forgottenByTheRerun = graph(
    "s p l e c t ok",
    [
      edge("s", "p"),
      edge("s", "l"),
      edge("p", "e"),
      edge("l", "e", "a"),
      edge("l", "t", "b"),
      edge("e", "t", "pass"),
      edge("e", "c", "fail"),
      bounded("c", "l", 2),
      edge("c", "ok", "exhausted"),
      edge("t", "ok"),
    ],
    { l: { outcomes: ["a", "b"] }, e: { join: "some" }, t: { join: "all" } },
  );

  it("does not start the join of forgottenByTheRerun without p's work", () => {
    let run = done(done(begin(forgottenByTheRerun), "s"), "p");
    for (let i = 0; i < 2; i++) {
      run = done(done(done(run, "l", "a"), "e", "fail"), "c", "fail");
    }
    run = done(run, "l", "b");
    expect(ran(run, "t")).toBe(0);
    expect(run.dropped.map((d) => d.at)).toContain("t");
  });

  /** As above, but `t` may also send the work back, through `c`. */
  const reachedTheJoinBefore = graph(
    "s p l e c t ok",
    [
      edge("s", "p"),
      edge("s", "l"),
      edge("p", "e"),
      edge("l", "e", "a"),
      edge("l", "t", "b"),
      edge("e", "t", "pass"),
      edge("e", "c", "fail"),
      edge("t", "ok", "ok"),
      edge("t", "c", "redo"),
      bounded("c", "l", 3),
      edge("c", "ok", "exhausted"),
    ],
    {
      l: { outcomes: ["a", "b"] },
      e: { join: "some" },
      t: { join: "all", outcomes: ["ok", "redo"] },
      c: { join: "some" },
    },
  );

  it("forgets work that reached the join the last time it ran", () => {
    let run = done(done(begin(reachedTheJoinBefore), "s"), "p");
    run = done(done(done(run, "l", "a"), "e", "pass"), "t", "redo");
    run = done(run, "c", "fail");
    run = done(done(done(run, "l", "a"), "e", "fail"), "c", "fail");
    run = done(run, "l", "b");
    expect(ran(run, "t")).toBe(2);
    expect(senders(run, "t")).toEqual(["l"]);
  });

  it("forgets work from before the loop's target, which the round redoes", () => {
    const g = graph(
      "s p a n c t ok",
      [
        edge("s", "p"),
        edge("p", "a"),
        edge("a", "n"),
        edge("a", "t", "pass"),
        edge("n", "t", "pass"),
        edge("n", "c", "fail"),
        loop("c", "a"),
        edge("t", "ok"),
      ],
      { t: { join: "all" } },
    );
    let run = done(done(done(begin(g), "s"), "p"), "a");
    run = done(done(run, "n", "fail"), "c", "fail");
    expect(run.marks.filter((m) => m.from === "p")).toEqual([]);
    run = done(run, "a", "pass");
    expect(running(run)).toEqual(["t"]);
  });
});

describe("a round gives back what a drop took", () => {
  /** `g` with the outcomes its edges name, as a revision would accept it. */
  function checked(g: Graph): Graph {
    const nodes = g.nodes.map((n) => {
      if (n.kind === "end") return n;
      const on = g.edges.filter((e) => e.from === n.id).map((e) => e.on);
      const outcomes = [...new Set(on)].filter((o) => o !== "exhausted");
      return { ...n, outcomes };
    });
    const result = { ...g, nodes };
    expectValid(result);
    return result;
  }

  /** `a` and `b` meet at `j`; `r` sends what `a` fails at back to it, once. */
  const repair = (
    ids = "",
    extra: GraphEdge[] = [],
    nodes: Nodes = {},
  ): Graph =>
    checked(
      graph(
        `s a b j r ${ids}ok`,
        [
          edge("s", "a"),
          edge("s", "b"),
          edge("a", "j", "pass"),
          edge("a", "r", "fail"),
          edge("b", "j"),
          bounded("r", "a", 1),
          edge("r", "ok", "exhausted"),
          edge("j", "ok"),
          ...extra,
        ],
        { j: { join: "all" }, ...nodes },
      ),
    );

  /** `a` fails and `b` is done, so `j` drops what `b` brought. */
  const droppedByJ = (g: Graph): WorkflowRun =>
    done(done(done(begin(g), "s"), "a", "fail"), "b");

  it("starts the join with the work it dropped and the repaired work", () => {
    let run = done(droppedByJ(repair()), "r", "fail");
    run = done(run, "a", "pass");

    expect(senders(run, "j")).toEqual(["a", "b"]);
    expect(run.dropped).toEqual([]);
  });

  it("reports the drop once when the join drops what it got back", () => {
    let run = done(droppedByJ(repair()), "r", "fail");
    expect(run.arrivals).toEqual([
      expect.objectContaining({ to: "j", from: "b" }),
    ]);
    expect(run.dropped).toEqual([]);

    run = done(done(run, "a", "fail"), "r", "fail");

    expect(running(run)).toEqual([]);
    expect(run.arrivals).toEqual([]);
    expect(run.dropped).toEqual([
      expect.objectContaining({ at: "j", arrivedFrom: ["b"] }),
    ]);
  });

  it("gives back what each of two joins in a row dropped", () => {
    const g = repair(
      "c k ",
      [edge("s", "c"), edge("c", "k"), edge("j", "k"), edge("k", "ok")],
      { k: { join: "all" } },
    );
    let run = done(droppedByJ(g), "c");
    expect(run.dropped.map((d) => d.at)).toEqual(["j", "k"]);

    run = done(done(run, "r", "fail"), "a", "pass");
    expect(senders(run, "j")).toEqual(["a", "b"]);
    run = done(run, "j");

    expect(senders(run, "k")).toEqual(["c", "j"]);
    expect(run.dropped).toEqual([]);
  });

  it("keeps the drop of a join that the loop does not lead back to", () => {
    const g = checked(
      graph(
        "s x y a j r ok",
        [
          edge("s", "x"),
          edge("s", "y"),
          edge("s", "a"),
          edge("x", "j", "pass"),
          edge("x", "ok", "fail"),
          edge("y", "j"),
          edge("j", "ok"),
          edge("a", "ok", "pass"),
          edge("a", "r", "fail"),
          bounded("r", "a", 1),
          edge("r", "ok", "exhausted"),
        ],
        { j: { join: "all" } },
      ),
    );
    let run = done(done(begin(g), "s"), "a", "fail");
    run = done(done(run, "x", "fail"), "y");

    run = done(run, "r", "fail");

    expect(running(run)).toEqual(["a"]);
    expect(run.arrivals.filter((a) => a.to === "j")).toEqual([]);
    expect(run.dropped).toEqual([
      expect.objectContaining({ at: "j", arrivedFrom: ["y"] }),
    ]);
  });

  it("gives back once the work of a sender that ran again in the meantime", () => {
    const g = repair("t ", [
      edge("b", "t"),
      bounded("t", "b", 1),
      edge("t", "ok", "pass"),
      edge("t", "ok", "exhausted"),
    ]);
    let run = done(done(droppedByJ(g), "t", "fail"), "b");
    expect(ran(run, "b")).toBe(2);

    run = done(run, "r", "fail");
    expect(run.arrivals.filter((a) => a.to === "j")).toEqual([
      expect.objectContaining({ to: "j", from: "b" }),
    ]);
    run = done(run, "a", "pass");

    expect(senders(run, "j")).toEqual(["a", "b"]);
  });

  it("does not give back what was dropped before the join last ran", () => {
    const g = repair("", [bounded("j", "a", 1), edge("j", "ok", "exhausted")]);
    let run = done(droppedByJ(g), "r", "fail");
    run = done(run, "a", "pass");
    expect(senders(run, "j")).toEqual(["a", "b"]);

    run = done(done(run, "j", "fail"), "a", "pass");

    expect(ran(run, "j")).toBe(2);
    expect(senders(run, "j")).toEqual(["a"]);
  });

  it("gives back both ways of a sender that has a second way to the join", () => {
    const g = repair("x ", [edge("b", "x"), edge("x", "j")]);
    let run = done(droppedByJ(g), "x");
    expect(run.dropped.map((d) => [...d.arrivedFrom].sort())).toEqual([
      ["b", "x"],
    ]);

    run = done(done(run, "r", "fail"), "a", "pass");

    expect(senders(run, "j")).toEqual(["a", "b", "x"]);
  });
});

describe("arrivedFrom", () => {
  const fork = graph(
    "s a b m ok",
    [
      edge("s", "a"),
      edge("s", "b"),
      edge("a", "m"),
      edge("b", "m"),
      edge("m", "ok"),
    ],
    { m: { join: "all" } },
  );
  const joined = () => done(done(done(begin(fork), "s"), "a"), "b");

  it("is empty for the execution that begins the run", () => {
    expect(begin(fork).executions[0]?.arrivedFrom).toEqual([]);
  });

  it("lists the senders of a join", () => {
    const run = joined();
    expect(senders(run, "a")).toEqual(["s"]);
    expect(senders(run, "m")).toEqual(["a", "b"]);
  });

  it("stays when the owner runs the node again", () => {
    const held = go(failNode(joined(), "m", "boom"));
    const run = go(decideNode(held, "m", { kind: "again" }));
    expect(ran(run, "m")).toBe(2);
    expect(senders(run, "m")).toEqual(["a", "b"]);
  });
});
