import { describe, expect, it } from "vitest";
import type {
  Graph,
  GraphEdge,
  GraphNode,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";
import type { WorkflowRun } from "../../../src/features/workflows/domain/model/run.ts";
import { finishNode } from "../../../src/features/workflows/domain/model/run-finish.ts";
import { isOver } from "../../../src/features/workflows/domain/model/run-result.ts";
import { reviseRun } from "../../../src/features/workflows/domain/model/run-revision.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { agent, edge, end } from "./support/check.ts";
import { known } from "./support/graphs.ts";

const RUNS = 150;
const MAX_STEPS = 200;

type Random = {
  readonly chance: (p: number) => boolean;
  readonly int: (min: number, max: number) => number;
  readonly pick: <T>(items: readonly T[]) => T;
};

function mulberry32(seed: number): Random {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number): number =>
    min + Math.floor(next() * (max - min + 1));
  return {
    chance: (p) => next() < p,
    int,
    pick: <T>(items: readonly T[]) => items[int(0, items.length - 1)] as T,
  };
}

const join = (random: Random) => (random.chance(0.5) ? "all" : "some");

const unique = (edges: readonly GraphEdge[]): GraphEdge[] => [
  ...new Map(edges.map((e) => [`${e.from} ${e.to} ${e.on}`, e])).values(),
];

/** What forward edges lead to from `from`, `from` included. */
function reachable(graph: Graph, from: string): Set<string> {
  const seen = new Set([from]);
  // A set is walked in insertion order, additions included.
  for (const at of seen) {
    for (const e of graph.edges) {
      if (e.from === at && e.maxTimes === undefined) seen.add(e.to);
    }
  }
  return seen;
}

/** Forward edges go to a later node; a `fail` may loop back to an ancestor. */
function drawGraph(random: Random): Graph {
  const ids = Array.from({ length: random.int(3, 7) }, (_, i) => `n${i}`);
  const order = [...ids, "ok"];
  const forks = new Set(ids.filter(() => random.chance(0.3)));
  const edges: GraphEdge[] = [];
  const loops: string[] = [];

  ids.forEach((from, i) => {
    const later = order.slice(i + 1);
    const forward = (on: string) =>
      edges.push(edge(from, random.pick(later), on));
    const next = ids[i + 1];
    if (next) {
      const source = ids[random.int(0, i)] as string;
      edges.push(edge(source, next, "pass"));
    }
    forward("pass");
    if (forks.has(from)) {
      forward("pass");
    } else if (random.chance(0.3)) {
      loops.push(from);
      forward("exhausted");
    } else {
      forward("fail");
    }
  });

  const nodes: GraphNode[] = ids.map((id) =>
    agent(id, {
      outcomes: forks.has(id) ? ["pass"] : ["pass", "fail"],
      join: join(random),
    }),
  );
  nodes.push(end("ok"));
  const forwardOnly = { start: "n0", nodes, edges };
  const back = loops.map((from) => {
    const targets = ids.filter((id) => reachable(forwardOnly, id).has(from));
    const maxTimes = random.int(1, 3);
    return edge(from, random.pick(targets), "fail", { maxTimes });
  });
  return { start: "n0", nodes, edges: unique([...edges, ...back]) };
}

function randomGraph(random: Random): Graph {
  for (let tries = 0; tries < 100; tries++) {
    const graph = drawGraph(random);
    if (checkGraph(graph, known).length === 0) return graph;
  }
  throw new Error("no valid graph drawn");
}

/** Without a node that never started: its incoming edges go further on. */
function without(random: Random, run: WorkflowRun): Graph | undefined {
  const { graph } = run;
  const free = graph.nodes.filter(
    (n) =>
      n.kind !== "end" &&
      n.id !== graph.start &&
      !run.executions.some((e) => e.node === n.id) &&
      !run.arrivals.some((a) => a.to === n.id),
  );
  if (free.length === 0) return undefined;
  const gone = random.pick(free).id;
  const onward = graph.edges.find(
    (e) => e.from === gone && e.maxTimes === undefined,
  );
  if (!onward) return undefined;

  const kept = graph.edges.filter((e) => e.from !== gone);
  // A loop into the node goes: its source takes `fail` forward instead.
  const unlooped = new Set(
    kept
      .filter((e) => e.to === gone && e.maxTimes !== undefined)
      .map((e) => e.from),
  );
  const edges = kept.flatMap((e) => {
    if (e.on === "exhausted" && unlooped.has(e.from)) return [];
    if (e.to !== gone) return [e];
    return [edge(e.from, onward.to, e.on)];
  });
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => n.id !== gone),
    edges: unique(edges),
  };
}

/** With a new node on a way from one node to a node not before it. */
function withNew(random: Random, run: WorkflowRun, id: string): Graph {
  const { graph } = run;
  const from = random.pick(graph.nodes.filter((n) => n.kind !== "end"));
  const on = from.outcomes[0] as string;
  const targets = graph.nodes.filter(
    (n) => !reachable(graph, n.id).has(from.id),
  );
  const to = random.pick(targets).id;
  if (random.chance(0.3)) {
    return { ...graph, edges: unique([...graph.edges, edge(from.id, to, on)]) };
  }
  const node = agent(id, { outcomes: ["pass"], join: join(random) });
  return {
    ...graph,
    nodes: [...graph.nodes, node],
    edges: [...graph.edges, edge(from.id, id, on), edge(id, to, "pass")],
  };
}

type Seen = { accepted: number; removals: number; additions: number };

function maybeRevise(
  random: Random,
  run: WorkflowRun,
  id: string,
  seen: Seen,
): WorkflowRun {
  const removal = random.chance(0.5);
  const next = removal ? without(random, run) : withNew(random, run, id);
  if (!next) return run;
  const revised = reviseRun(run, next, {
    by: "human",
    reason: "the plan changed",
    known,
  });
  if ("problems" in revised) return run;
  expect(checkGraph(revised.run.graph, known)).toEqual([]);
  seen.accepted++;
  if (removal) seen.removals++;
  else seen.additions++;
  return revised.run;
}

function checkedStart(run: WorkflowRun): WorkflowRun {
  const next = startDue(run).run;
  const nodes = next.executions
    .filter((e) => e.state !== "ended")
    .map((e) => e.node);
  expect(new Set(nodes).size, `active twice: ${nodes}`).toBe(nodes.length);
  return next;
}

function walkRun(seed: number, seen: Seen): void {
  const random = mulberry32(seed);
  let run = checkedStart(startRun(randomGraph(random), {}));

  for (let step = 0; ; step++) {
    const active = run.executions.filter((e) => e.state !== "ended");
    if (active.length === 0) break;
    expect(step, "the run does not end").toBeLessThan(MAX_STEPS);
    if (random.chance(0.4)) {
      run = checkedStart(maybeRevise(random, run, `m${step}`, seen));
      continue;
    }
    const { node } = random.pick(active);
    const found = run.graph.nodes.find((n) => n.id === node);
    const outcomes = found && found.kind !== "end" ? found.outcomes : [];
    run = checkedStart(finishNode(run, node, random.pick(outcomes)));
  }

  expect(run.arrivals, "the run hangs").toEqual([]);
  expect(isOver(run)).toBe(true);
}

describe("revised runs of random graphs", () => {
  it("never hang, run for ever or run a node twice at once", () => {
    const seen: Seen = { accepted: 0, removals: 0, additions: 0 };
    for (let seed = 1; seed <= RUNS; seed++) {
      try {
        walkRun(seed, seen);
      } catch (cause) {
        const why = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`seed ${seed}: ${why}`, { cause });
      }
    }
    expect(seen.accepted).toBeGreaterThan(100);
    expect(seen.removals).toBeGreaterThan(20);
    expect(seen.additions).toBeGreaterThan(20);
  }, 3000);
});
