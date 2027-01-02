import { describe, expect, it } from "vitest";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../src/features/workflows/domain/model/graph-check.ts";
import {
  type Execution,
  executionsUsed,
  maxExecutionsOf,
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

/**
 * Forward edges only go from an earlier node to a later one. A loop edge leads
 * back: to its source, or to a node that reaches it by forward edges.
 */
function randomGraph(random: Random): Graph {
  const size = random.int(3, 9);
  const ids = Array.from({ length: size }, (_, i) => `n${i}`);
  const order = [...ids, "ok", "no"];
  const edges = new Map<string, GraphEdge>();
  const add = (edge: GraphEdge): void => {
    const key = `${edge.from} ${edge.to} ${edge.on}`;
    if (!edges.has(key)) edges.set(key, edge);
  };
  const back: { from: string; on: string }[] = [];
  // A plain fork has one outcome, so all its edges are taken together. Check 5
  // promises nothing about a branch without one.
  const forks = new Set(ids.filter(() => random.chance(0.3)));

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
      const on = forks.has(source) ? "pass" : random.pick(OUTCOMES);
      add({ from: source, to: next, on });
    }
    if (forks.has(from)) {
      forward("pass");
      forward("pass");
      return;
    }
    for (const on of OUTCOMES) {
      const loop = random.chance(on === "fail" ? 0.4 : 0.1);
      if (loop) {
        loops = true;
        back.push({ from, on });
      }
      if (!loop || random.chance(0.25)) forward(on);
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
    outcomes: forks.has(id) ? ["pass"] : OUTCOMES,
    join: random.chance(0.5) ? "all" : "some",
  }));
  nodes.push(
    { id: "ok", kind: "end", name: "ok", result: "success" },
    { id: "no", kind: "end", name: "no", result: "failed" },
  );

  // Only now are the forward ancestors of every source known.
  const reaches = forwardReaches({
    start: "n0",
    nodes,
    edges: [...edges.values()],
  });
  // A loop into a join all needs that join on every way from the start to the
  // edge's source, or to be the source. Other targets may be any ancestor.
  const joinAll = new Set(
    nodes.flatMap((n) => (n.kind !== "end" && n.join === "all" ? [n.id] : [])),
  );
  const allowed = (all: GraphEdge[], from: string, to: string): boolean =>
    to === from ||
    !joinAll.has(to) ||
    !reachable(
      all.filter((e) => e.from !== to),
      "n0",
    ).has(from);
  const forward = [...edges.values()];
  const loops = back.map(({ from, on }) => {
    const targets = ids.filter(
      (id) => reaches(id, from) && allowed(forward, from, id),
    );
    return { from, on, to: random.pick(targets), maxTimes: random.int(1, 3) };
  });
  // Another loop may open a way around a join: such a loop turns to its source.
  const every = [...forward, ...loops];
  for (const loop of loops) {
    add(allowed(every, loop.from, loop.to) ? loop : { ...loop, to: loop.from });
  }

  // Every node reaches an end, and an end that nothing leads to goes.
  for (const id of [...ids].reverse()) {
    const reached = reachable([...edges.values()], id);
    if (reached.has("ok") || reached.has("no")) continue;
    const on = forks.has(id) ? "pass" : random.pick(OUTCOMES);
    add({ from: id, to: random.pick(["ok", "no"]), on });
  }
  const targets = new Set([...edges.values()].map((e) => e.to));

  return {
    start: "n0",
    nodes: nodes.filter((n) => n.kind !== "end" || targets.has(n.id)),
    edges: [...edges.values()],
    ...(random.chance(0.2)
      ? { limits: { maxExecutions: random.int(3, 12) } }
      : {}),
  };
}

/** What `edges` lead to from `from`, `from` included. */
function reachable(edges: readonly GraphEdge[], from: string): Set<string> {
  const seen = new Set([from]);
  // A set is walked in insertion order, additions included.
  for (const at of seen) {
    for (const edge of edges) if (edge.from === at) seen.add(edge.to);
  }
  return seen;
}

const forwardEdges = (graph: Graph): GraphEdge[] =>
  graph.edges.filter((e) => e.maxTimes === undefined);

/** Whether forward edges lead from `a` to `b`, or they are the same node. */
type Reaches = (a: string, b: string) => boolean;

function forwardReaches(graph: Graph): Reaches {
  const edges = forwardEdges(graph);
  const sets = new Map(graph.nodes.map(({ id }) => [id, reachable(edges, id)]));
  return (a, b) => sets.get(a)?.has(b) ?? false;
}

/**
 * For each node, the nodes that the graph alone promises have returned before
 * it starts.
 */
function returnedBefore(graph: Graph): Map<string, Set<string>> {
  const { start, edges } = graph;
  const forward = forwardEdges(graph);
  const agents = graph.nodes.filter((n) => n.kind !== "end");
  const before = new Map<string, Set<string>>();

  for (const { id: at, join } of agents) {
    // The targets of the forks that every way to a join all goes through: all
    // the edges of such a fork are taken together.
    const branches = agents.flatMap(({ id: fork }) => {
      const own = edges.filter((e) => e.from === fork);
      const together =
        join === "all" &&
        fork !== at &&
        own.every((e) => e.on === own[0]?.on && !e.when);
      if (!together) return [];
      const others = edges.filter((e) => e.from !== fork);
      if (reachable(others, start).has(at)) return [];
      return own.map(({ to }) => ({
        to,
        siblings: own.map((e) => e.to).filter((other) => other !== to),
      }));
    });

    const promised = agents
      .map((n) => n.id)
      .filter((x) => {
        if (x === at) return false;
        const unreturned = edges.filter(
          (e) => e.from !== x || e.on === "error",
        );
        if (!reachable(unreturned, start).has(at)) return true;
        const around = forward.filter((e) => e.from !== x);
        // Nothing is promised about a node that another branch also leads to.
        // It may drop while that branch still reaches `at`, as in s -> a, b;
        // a pass -> b, a fail -> t; b -> t.
        return branches.some(
          ({ to, siblings }) =>
            !siblings.some((other) => reachable(forward, other).has(x)) &&
            reachable(forward, to).has(at) &&
            (to === x || !reachable(around, to).has(at)),
        );
      });
    before.set(at, new Set(promised));
  }

  for (const [at, set] of before) {
    for (const via of set) {
      for (const x of before.get(via) ?? []) set.add(x);
    }
    set.delete(at);
  }
  return before;
}

const active = (run: WorkflowRun): Execution[] =>
  run.executions.filter((e) => e.state !== "ended");

type Seen = { loops: number; drops: number; holds: number; promises: number };

/** An execution as the test saw it: when it began and ended, where it went. */
type Past = {
  readonly node: string;
  readonly started: number;
  /** Absent too when the owner ran the node again or ended the run. */
  ended?: number;
  took: readonly string[];
  /** Whether it still tells which branches its node turned away. */
  branch: boolean;
};

type Walk = {
  readonly reaches: Reaches;
  readonly returned: Map<string, Set<string>>;
  /** In the order of `run.executions`. */
  readonly past: Past[];
  clock: number;
  /** Whether it was checked on a node that has something promised. */
  checked: boolean;
};

function noteStarts(walk: Walk, run: WorkflowRun): void {
  for (const { node } of run.executions.slice(walk.past.length)) {
    const started = ++walk.clock;
    walk.past.push({ node, started, took: [], branch: true });
  }
}

/** The nodes that ended and whose edges did not, in the end, lead to `at`. */
function turnedAway(walk: Walk, at: string): string[] {
  const known = new Map<Past, boolean>();
  const arrived = (e: Past): boolean => {
    let found = known.get(e);
    if (found === undefined) {
      found = e.took.some(
        (x) =>
          x === at ||
          (walk.reaches(x, at) &&
            walk.past.some(
              (f) => f.node === x && f.started > (e.ended ?? 0) && arrived(f),
            )),
      );
      known.set(e, found);
    }
    return found;
  };
  return walk.past
    .filter(
      (e) =>
        e.branch &&
        e.ended !== undefined &&
        e.node !== at &&
        walk.reaches(e.node, at) &&
        !arrived(e),
    )
    .map((e) => e.node);
}

type Step = { run: WorkflowRun; decision?: Decision };

function randomStep(
  random: Random,
  run: WorkflowRun,
  { node, state, heldFor }: Execution,
  seen: Seen,
): Step {
  if (state === "running") {
    if (random.chance(0.08)) return { run: failNode(run, node, "boom") };
    if (random.chance(0.1)) {
      seen.holds++;
      const reason = random.pick(["answer", "approval"] as const);
      return { run: holdNode(run, node, reason) };
    }
    const found = run.graph.nodes.find((n) => n.id === node);
    const outcomes = found?.kind === "end" ? [] : (found?.outcomes ?? []);
    return { run: finishNode(run, node, random.pick(outcomes)) };
  }
  if (heldFor !== "owner") return { run: releaseNode(run, node) };

  const edges = run.graph.edges.filter((e) => e.from === node);
  const choices: Decision[] = [{ kind: "again" }, { kind: "skip" }];
  for (const on of new Set(edges.map((e) => e.on))) {
    choices.push({ kind: "take", on });
  }
  const decision: Decision = random.chance(0.05)
    ? { kind: "end" }
    : random.pick(choices);
  try {
    return { run: decideNode(run, node, decision), decision };
  } catch (error) {
    if (!(error instanceof InvalidRunStepError)) throw error;
    const skip: Decision = { kind: "skip" };
    return { run: decideNode(run, node, skip), decision: skip };
  }
}

/** Notes what `execution` of `before` took, if the step ended it. */
function noteStep(
  walk: Walk,
  before: WorkflowRun,
  execution: Execution,
  { run, decision }: Step,
): void {
  const index = before.executions.indexOf(execution);
  const past = walk.past[index];
  const kind = decision?.kind;
  const ended = run.executions[index]?.state === "ended";
  if (past && ended && kind !== "again" && kind !== "end") {
    past.ended = ++walk.clock;
    past.took = run.arrivals
      .slice(before.arrivals.length)
      .filter((a) => a.from === execution.node)
      .map((a) => a.to);
  }
  noteStarts(walk, run);
}

function checkedStart(walk: Walk, before: WorkflowRun): WorkflowRun {
  const { reaches } = walk;
  const { run, started, dropped } = startDue(before);
  noteStarts(walk, run);
  const byLoop = (node: string): boolean =>
    before.arrivals.some((a) => a.to === node && a.loop);
  const joinsAll = (node: string): boolean => {
    const found = run.graph.nodes.find((n) => n.id === node);
    return found?.kind !== "end" && found?.join === "all";
  };

  for (const { node } of started.filter((s) => byLoop(s.node))) {
    for (const e of walk.past) if (reaches(node, e.node)) e.branch = false;
    const stale = run.arrivals.filter(
      (a) => !a.loop && a.from !== undefined && reaches(node, a.from),
    );
    expect(stale, `left over after ${node} started by a loop`).toEqual([]);
  }
  for (const { node } of started) {
    // A loop starts its target without waiting for branches to arrive again.
    if (!byLoop(node) && joinsAll(node)) {
      const away = turnedAway(walk, node);
      expect(away, `join all ${node} started, turned away`).toEqual([]);
    }
    const promised = [...(walk.returned.get(node) ?? [])];
    if (promised.length === 0) continue;
    const missing = promised.filter(
      (x) => !run.executions.some((e) => e.node === x && e.state === "ended"),
    );
    expect(missing, `${node} started before these returned`).toEqual([]);
    walk.checked = true;
  }
  for (const { at } of dropped) expect(joinsAll(at)).toBe(true);

  const nodes = active(run).map((e) => e.node);
  expect(new Set(nodes).size, `active twice: ${nodes}`).toBe(nodes.length);
  const cap = Math.min(run.graph.limits?.maxExecutions ?? 100, 100);
  expect(run.executions.length).toBeLessThanOrEqual(cap);
  return run;
}

function walkRun(seed: number, seen: Seen): void {
  const random = mulberry32(seed);
  const graph = randomGraph(random);
  expect(checkGraph(graph, { agents: [], teams: [], shapes: {} })).toEqual([]);
  const walk: Walk = {
    reaches: forwardReaches(graph),
    returned: returnedBefore(graph),
    past: [],
    clock: 0,
    checked: false,
  };
  let run = checkedStart(walk, startRun(graph, {}));

  let steps = 0;
  while (active(run).length > 0) {
    expect(++steps, "the run does not end").toBeLessThanOrEqual(MAX_STEPS);
    const execution = random.pick(active(run));
    const step = randomStep(random, run, execution, seen);
    noteStep(walk, run, execution, step);
    run = checkedStart(walk, step.run);
  }

  // At the cap, what the held-back nodes wait with stays.
  if (executionsUsed(run) < maxExecutionsOf(graph)) {
    expect(run.arrivals, "the run hangs").toEqual([]);
  }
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
  if (walk.checked) seen.promises++;
}

describe("runs of random graphs", () => {
  it("never hang, run for ever or break the start rule", () => {
    const seen: Seen = { loops: 0, drops: 0, holds: 0, promises: 0 };
    for (let seed = 1; seed <= RUNS; seed++) {
      try {
        walkRun(seed, seen);
      } catch (cause) {
        const why = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`seed ${seed}: ${why}`, { cause });
      }
    }
    expect(seen.loops).toBeGreaterThan(50);
    expect(seen.drops).toBeGreaterThan(50);
    expect(seen.holds).toBeGreaterThan(50);
    expect(seen.promises).toBeGreaterThan(50);
  }, 5000);
});
