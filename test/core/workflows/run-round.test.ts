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
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

function edge(from: string, to: string, on = "done"): GraphEdge {
  return { from, to, on };
}

function loop(from: string, to: string): GraphEdge {
  return { from, to, on: "fail", maxTimes: 2 };
}

type Nodes = Record<string, { join?: "all"; outcomes?: string[] }>;

/** Starts at the first of `ids`; `ok` is the end node. */
function graph(
  ids: string,
  edges: readonly GraphEdge[],
  nodes: Nodes = {},
): Graph {
  const list = ids.split(" ").map((id): GraphNode => {
    if (id === "ok") return { id, kind: "end", name: id, result: "success" };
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
