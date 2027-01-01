import { describe, expect, it } from "vitest";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import type {
  Execution,
  WorkflowRun,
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

const RUNS = 1000;
const MAX_STEPS = 1000;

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

const OUTCOMES = ["pass", "fail"] as const;

/** Forward edges only go from an earlier node to a later one. */
function randomGraph(random: Random): Graph {
  const size = random.int(3, 9);
  const ids = Array.from({ length: size }, (_, i) => `n${i}`);
  const order = [...ids, "ok", "no"];
  const edges = new Map<string, GraphEdge>();
  const add = (edge: GraphEdge): void => {
    const key = `${edge.from} ${edge.to} ${edge.on}`;
    if (!edges.has(key)) edges.set(key, edge);
  };

  ids.forEach((from, i) => {
    const later = order.slice(i + 1);
    const forward = (on: string): void =>
      add({
        from,
        to: random.chance(0.06) ? OWNER : random.pick(later),
        on,
      });
    let loops = false;
    // Every node but the start has a way in from an earlier one.
    const next = ids[i + 1];
    if (next) {
      const source = ids[random.int(0, i)] ?? from;
      add({ from: source, to: next, on: random.pick(OUTCOMES) });
    }
    for (const on of OUTCOMES) {
      const back = random.chance(on === "fail" ? 0.4 : 0.1);
      if (back) {
        loops = true;
        const to = ids[random.int(0, i)] ?? from;
        add({ from, to, on, maxTimes: random.int(1, 3) });
      }
      if (!back || random.chance(0.25)) forward(on);
      if (random.chance(0.35)) forward(on);
    }
    if (loops) forward("exhausted");
    if (random.chance(0.15)) forward("error");
  });

  const nodes: GraphNode[] = ids.map((id) => ({
    id,
    kind: "agent",
    agent: OWNER,
    instructions: "",
    outcomes: OUTCOMES,
    join: random.chance(0.5) ? "all" : "some",
  }));
  nodes.push(
    { id: "ok", kind: "end", name: "ok", result: "success" },
    { id: "no", kind: "end", name: "no", result: "failed" },
  );
  return {
    start: "n0",
    nodes,
    edges: [...edges.values()],
    ...(random.chance(0.2)
      ? { limits: { maxExecutions: random.int(3, 12) } }
      : {}),
  };
}

/** Whether forward edges lead from `a` to `b`, or they are the same node. */
type Reaches = (a: string, b: string) => boolean;

function forwardReaches(graph: Graph): Reaches {
  const sets = new Map<string, Set<string>>();
  for (const node of graph.nodes) {
    const seen = new Set([node.id]);
    // A set is walked in insertion order, additions included.
    for (const at of seen) {
      for (const edge of graph.edges) {
        if (edge.from === at && edge.maxTimes === undefined) seen.add(edge.to);
      }
    }
    sets.set(node.id, seen);
  }
  return (a, b) => sets.get(a)?.has(b) ?? false;
}

const active = (run: WorkflowRun): Execution[] =>
  run.executions.filter((e) => e.state !== "ended");

type Seen = { loops: number; drops: number; holds: number };

/** The branches turned away, as the test tracks them: `at` by `from`. */
type Turned = Map<string, Set<string>>;

function randomStep(
  random: Random,
  run: WorkflowRun,
  { node, state, heldFor }: Execution,
  seen: Seen,
): { run: WorkflowRun; decision?: Decision["kind"] } {
  if (state === "running") {
    if (random.chance(0.08)) return { run: failNode(run, node, "boom") };
    if (random.chance(0.1)) {
      seen.holds++;
      const reason = random.pick(["answer", "approval"] as const);
      return { run: holdNode(run, node, reason) };
    }
    return { run: finishNode(run, node, random.pick(OUTCOMES)) };
  }
  if (heldFor !== "owner") return { run: releaseNode(run, node) };

  const edges = run.graph.edges.filter((e) => e.from === node);
  const choices: Decision[] = [{ kind: "again" }, { kind: "skip" }];
  for (const { to, on } of edges) choices.push({ kind: "take", to, on });
  const decision: Decision = random.chance(0.05)
    ? { kind: "end" }
    : random.pick(choices);
  try {
    return {
      run: decideNode(run, node, decision),
      decision: decision.kind,
    };
  } catch (error) {
    if (!(error instanceof InvalidRunStepError)) throw error;
    return {
      run: decideNode(run, node, { kind: "skip" }),
      decision: "skip",
    };
  }
}

/** Notes what `node` turned away if this step ended it. */
function noteTurned(
  turned: Turned,
  reaches: Reaches,
  run: WorkflowRun,
  node: string,
): void {
  const chosen = run.arrivals.filter((a) => a.from === node).map((a) => a.to);
  for (const { id } of run.graph.nodes) {
    if (id === node || !reaches(node, id)) continue;
    if (chosen.some((x) => reaches(x, id))) continue;
    turned.set(id, (turned.get(id) ?? new Set()).add(node));
  }
}

function checkedStart(
  turned: Turned,
  reaches: Reaches,
  before: WorkflowRun,
): WorkflowRun {
  const { run, started, dropped } = startDue(before);
  const byLoop = (node: string): boolean =>
    before.arrivals.some((a) => a.to === node && a.loop);

  for (const { node } of started.filter((s) => byLoop(s.node))) {
    for (const froms of turned.values()) {
      for (const from of froms) if (reaches(node, from)) froms.delete(from);
    }
    const stale = run.arrivals.filter(
      (a) => !a.loop && a.from !== undefined && reaches(node, a.from),
    );
    expect(stale, `left over after ${node} started by a loop`).toEqual([]);
  }
  for (const { node } of started) {
    const join = run.graph.nodes.find((n) => n.id === node);
    if (!byLoop(node) && join?.kind !== "end" && join?.join === "all") {
      const away = [...(turned.get(node) ?? [])];
      expect(away, `join all ${node} started`).toEqual([]);
    }
    turned.delete(node);
  }
  for (const { at } of dropped) turned.delete(at);

  const nodes = active(run).map((e) => e.node);
  expect(new Set(nodes).size, `active twice: ${nodes}`).toBe(nodes.length);
  const cap = Math.min(run.graph.limits?.maxExecutions ?? 100, 100);
  expect(run.executions.length).toBeLessThanOrEqual(cap);
  return run;
}

function walk(seed: number, seen: Seen): void {
  const random = mulberry32(seed);
  const graph = randomGraph(random);
  const reaches = forwardReaches(graph);
  const turned: Turned = new Map();
  let run = checkedStart(turned, reaches, startRun(graph, {}));

  let steps = 0;
  while (active(run).length > 0) {
    expect(++steps, "the run does not end").toBeLessThanOrEqual(MAX_STEPS);
    const execution = random.pick(active(run));
    const step = randomStep(random, run, execution, seen);
    const index = run.executions.indexOf(execution);
    const ended = step.run.executions[index]?.state === "ended";
    if (ended && step.decision !== "again" && step.decision !== "end") {
      noteTurned(turned, reaches, step.run, execution.node);
    }
    run = checkedStart(turned, reaches, step.run);
  }

  expect(run.arrivals, "the run hangs").toEqual([]);
  expect(isOver(run)).toBe(true);
  expect(runResult(run)).toBeDefined();

  const loopTaken = run.counts.some((count) =>
    graph.edges.some(
      (e) =>
        e.maxTimes !== undefined &&
        e.from === count.from &&
        e.to === count.to &&
        e.on === count.on,
    ),
  );
  if (loopTaken) seen.loops++;
  if (run.dropped.length > 0) seen.drops++;
}

describe("runs of random graphs", () => {
  it("never hang, run for ever or break the start rule", () => {
    const seen: Seen = { loops: 0, drops: 0, holds: 0 };
    for (let seed = 1; seed <= RUNS; seed++) {
      try {
        walk(seed, seen);
      } catch (cause) {
        const why = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`seed ${seed}: ${why}`, { cause });
      }
    }
    expect(seen.loops).toBeGreaterThan(50);
    expect(seen.drops).toBeGreaterThan(50);
    expect(seen.holds).toBeGreaterThan(50);
  }, 5000);
});
