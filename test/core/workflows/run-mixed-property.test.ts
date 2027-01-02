// Random runs that mix what the other property tests cover one at a time:
// revisions, `for_each`, loops, both joins, owner decisions and a low cap.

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
  countExecutions,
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
  decideItem,
  failItem,
  finishItem,
  holdItem,
  releaseItem,
} from "../../../src/features/workflows/domain/model/run-item-steps.ts";
import {
  giveItems,
  startItems,
} from "../../../src/features/workflows/domain/model/run-items.ts";
import {
  isOver,
  runResult,
} from "../../../src/features/workflows/domain/model/run-result.ts";
import { reviseRun } from "../../../src/features/workflows/domain/model/run-revision.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { agent, edge, end, expectValid } from "./support/check.ts";
import { known } from "./support/graphs.ts";

const RUNS = 2000;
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

const join = (random: Random) => (random.chance(0.5) ? "all" : "some");

const unique = (edges: readonly GraphEdge[]): GraphEdge[] => [
  ...new Map(edges.map((e) => [`${e.from} ${e.to} ${e.on}`, e])).values(),
];

const reached = new WeakMap<Graph, Map<string, Set<string>>>();

/** What forward edges lead to from `from`, `from` included. */
function reachable(graph: Graph, from: string): Set<string> {
  const known = reached.get(graph) ?? new Map<string, Set<string>>();
  reached.set(graph, known);
  let seen = known.get(from);
  if (seen) return seen;
  seen = new Set([from]);
  // A set is walked in insertion order, additions included.
  for (const at of seen) {
    for (const e of graph.edges) {
      if (e.from === at && e.maxTimes === undefined) seen.add(e.to);
    }
  }
  known.set(from, seen);
  return seen;
}

const reaches = (graph: Graph, a: string, b: string): boolean =>
  reachable(graph, a).has(b);

function joinsAll(graph: Graph, id: string): boolean {
  const found = graph.nodes.find((n) => n.id === id);
  return found !== undefined && found.kind !== "end" && found.join === "all";
}

/**
 * The `pass` edges of two joins in a row, n4 and n5, so that the work of a
 * branch crosses the first on its way to the second, and n3 reaches it apart.
 */
const STAGED: Skeleton = {
  n0: { pass: ["n1", "n2", "n3"] },
  n1: { pass: ["n4"] },
  n2: { pass: ["n4"] },
  n3: { pass: ["n5"] },
  n4: { pass: ["n5"] },
  n5: { pass: ["ok"] },
};

/**
 * A loop from n4 to n1 starts a new round, which removes the mark that n3 had at
 * n5 while n2 had worked for n3 outside it. n1 also reaches n5 apart from n3.
 */
const LOOPED: Skeleton = {
  n0: { pass: ["n1", "n2"] },
  n1: { pass: ["n3", "n4"], fail: "n5" },
  n2: { pass: ["n3"] },
  n3: { pass: ["n5"], fail: "ok" },
  n4: { pass: ["ok"], loop: "n1" },
  n5: { pass: ["ok"] },
};

/**
 * n1 and n2 meet at n4, and n3 is where n1 goes on `fail`: from there a loop
 * repairs n1 after n4 dropped what n2 brought. A second join, n5, takes n4's
 * work and may take n2's.
 */
const REPAIRED: Skeleton = {
  n0: { pass: ["n1", "n2"] },
  n1: { pass: ["n4"], fail: "n3" },
  n2: { pass: ["n4"] },
  n3: { pass: ["ok"], loop: "n1" },
  n4: { pass: ["n5"] },
  n5: { pass: ["ok"] },
};

/**
 * n3 leads n1 to the join n4 too: when it passes while n2 runs, a revision may
 * draw n1's only way to the join away.
 */
const WAITING: Skeleton = { ...REPAIRED, n3: { pass: ["ok"], fail: "n4" } };

/** Forced edges; where `fail` or `loop` is not drawn, it is as anywhere. */
type Skeleton = Readonly<
  Record<
    string,
    { pass: readonly string[]; fail?: string; loop?: string } | undefined
  >
>;

/** Forward edges go to a later node; a `fail` may loop back to an ancestor. */
function drawGraph(random: Random): Graph {
  const skeleton = [
    STAGED,
    STAGED,
    LOOPED,
    LOOPED,
    REPAIRED,
    REPAIRED,
    WAITING,
    WAITING,
  ][random.int(0, 11)];
  const branched = skeleton === REPAIRED || skeleton === WAITING;
  // A forced shape must often run to its end: less of what cuts a run short.
  const often = skeleton ? 0.4 : 1;
  const length = skeleton ? 6 : random.int(3, 6);
  const ids = Array.from({ length }, (_, i) => `n${i}`);
  const order = [...ids, "ok"];
  const forks = new Set(
    skeleton
      ? // In LOOPED, n2 must get its work to n3.
        skeleton === LOOPED || (branched && random.chance(0.4))
        ? ["n0", "n2"]
        : ["n0"]
      : ids.filter(() => random.chance(0.35)),
  );
  const edges: GraphEdge[] = [];
  const loops: { from: string; to?: string }[] = [];

  ids.forEach((from, i) => {
    const later = order.slice(i + 1);
    const forward = (on: string) =>
      edges.push(
        edge(from, random.chance(0.04) ? OWNER : random.pick(later), on),
      );
    const forced = skeleton?.[from];
    if (forced) {
      for (const to of forced.pass) edges.push(edge(from, to, "pass"));
      // The second join of a branched shape takes n2's work as well.
      if (branched && from === "n2" && forks.has(from)) {
        edges.push(edge(from, "n5", "pass"));
      }
    } else {
      const next = ids[i + 1];
      if (next) {
        const source = ids[random.int(0, i)] as string;
        edges.push(edge(source, next, "pass"));
      }
      forward("pass");
      if (forks.has(from)) forward("pass");
    }
    if (!forks.has(from)) {
      const drawn = forced !== undefined && random.chance(0.8);
      if (drawn && forced.loop) {
        loops.push({ from, to: forced.loop });
        forward("exhausted");
      } else if (drawn && forced.fail) {
        edges.push(edge(from, forced.fail, "fail"));
      } else if (random.chance(0.3)) {
        loops.push({ from });
        forward("exhausted");
      } else {
        forward("fail");
      }
    }
    if (random.chance(0.15)) forward("error");
  });

  const nodes: GraphNode[] = ids.map((id) =>
    agent(id, {
      outcomes: forks.has(id) ? ["pass"] : ["pass", "fail"],
      join:
        skeleton && random.chance(branched ? 0.8 : 0.6) ? "all" : join(random),
      ...(random.chance(0.25 * often)
        ? {
            forEach: {
              over: { parameter: "list" },
              atOnce: random.int(1, 3),
              max: random.int(1, 3),
              allowFailedItems: random.chance(0.5),
            },
          }
        : {}),
    }),
  );
  nodes.push(end("ok"));
  const graph: Graph = {
    start: "n0",
    parameters: [
      { name: "list", type: "list", description: "", required: false },
    ],
    nodes,
    edges,
    // A tight cap on STAGED holds one of its three branches back.
    ...(random.chance(skeleton === LOOPED || branched ? 0.2 : 0.6)
      ? { limits: { maxExecutions: random.int(2, skeleton ? 7 : 14) } }
      : {}),
  };
  const back = loops.map(({ from, to }) => {
    const targets = ids.filter((id) => reaches(graph, id, from));
    const maxTimes = random.int(1, 3);
    return edge(from, to ?? random.pick(targets), "fail", { maxTimes });
  });
  return { ...graph, edges: unique([...edges, ...back]) };
}

function randomGraph(random: Random): Graph {
  for (let tries = 0; tries < 200; tries++) {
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

/** With a new edge, maybe through a new node, to a node not before it. */
function withNew(random: Random, run: WorkflowRun, id: string): Graph {
  const { graph } = run;
  const from = random.pick(graph.nodes.filter((n) => n.kind !== "end"));
  const on = from.outcomes[0] as string;
  const targets = graph.nodes.filter((n) => !reaches(graph, n.id, from.id));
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

/** With one forward edge led elsewhere, which may cut work off from a join. */
function rewired(random: Random, { graph }: WorkflowRun): Graph | undefined {
  const old = random.pick(
    graph.edges.filter((e) => e.maxTimes === undefined && e.to !== OWNER),
  );
  const targets = graph.nodes.filter(
    (n) => n.id !== old.to && !reaches(graph, n.id, old.from),
  );
  if (targets.length === 0) return undefined;
  const to = random.pick(targets).id;
  return {
    ...graph,
    edges: unique(graph.edges.map((e) => (e === old ? { ...e, to } : e))),
  };
}

/** With an edge into a join `all` led to the end: a way to it drawn away. */
function detached(random: Random, { graph }: WorkflowRun): Graph | undefined {
  const into = graph.edges.filter(
    (e) => e.maxTimes === undefined && joinsAll(graph, e.to),
  );
  if (into.length === 0) return undefined;
  const old = random.pick(into);
  return {
    ...graph,
    edges: unique(graph.edges.map((e) => (e === old ? { ...e, to: "ok" } : e))),
  };
}

/** Every limit higher, which only the human may do. */
function raised(random: Random, { graph }: WorkflowRun): Graph {
  const most = graph.limits?.maxExecutions;
  return {
    ...graph,
    edges: graph.edges.map((e) =>
      e.maxTimes === undefined
        ? e
        : { ...e, maxTimes: Math.min(e.maxTimes + 1, 10) },
    ),
    ...(most === undefined
      ? {}
      : { limits: { maxExecutions: most + random.int(1, 10) } }),
  };
}

/** An execution as the test saw it: when it began and ended, where it went. */
type Past = {
  readonly node: string;
  readonly started: number;
  /** Absent too when the owner ran the node again or ended the run. */
  ended?: number;
  took: readonly string[];
  /** The joins that it could have led to when it ended, and still counts for. */
  could: ReadonlySet<string>;
  /** Whether it still tells which branches its node turned away. */
  branch: boolean;
};

type Walk = {
  /** In the order of `run.executions`. */
  readonly past: Past[];
  /** The joins that dropped their arrivals, and when. */
  readonly dropped: { readonly node: string; readonly when: number }[];
  /** Arrivals that a join dropped and nothing has made up for. */
  readonly lost: Map<string, { readonly at: string; readonly from: string }>;
  readonly seen: Seen;
  clock: number;
};

type Seen = Record<
  | "unchanged"
  | "raised"
  | "reshaped"
  | "decisions"
  | "failedItems"
  | "heldItems"
  | "loops"
  | "drops"
  | "givenBack"
  | "joins"
  | "heldByCap"
  | "resumed",
  number
>;

function noteStarts(walk: Walk, run: WorkflowRun): void {
  for (const { node } of run.executions.slice(walk.past.length)) {
    const started = ++walk.clock;
    // A node that runs again, by a loop or by an edge that a revision drew into
    // it, replaces what it sent before.
    for (const e of walk.past) {
      if (e.node === node) e.branch = false;
    }
    const could = new Set<string>();
    walk.past.push({ node, started, took: [], could, branch: true });
    // The join ran, or the sender does its work again.
    for (const [key, { at, from }] of walk.lost) {
      if (at === node || from === node) walk.lost.delete(key);
    }
  }
}

/**
 * The loops that started `targets` lead back to joins that dropped arrivals from
 * outside these rounds: each waits there again, or the join took it at once.
 */
function checkGivenBack(
  walk: Walk,
  run: WorkflowRun,
  targets: readonly string[],
): void {
  const { graph } = run;
  const inRound = (node: string): boolean =>
    targets.some((target) => reaches(graph, target, node));
  for (const [key, { at, from }] of walk.lost) {
    if (inRound(from)) {
      walk.lost.delete(key);
      continue;
    }
    if (!inRound(at)) continue;
    const taken = run.executions.findLast((e) => e.node === at)?.arrivedFrom;
    const back =
      run.arrivals.some((a) => a.to === at && a.from === from) ||
      (targets.includes(at) && taken?.includes(from) === true);
    expect(back, `${at} did not get back the work of ${from}`).toBe(true);
    const told = run.dropped.filter(
      (d) => d.at === at && d.arrivedFrom.includes(from),
    );
    expect(told, `a drop at ${at} that was given back`).toEqual([]);
    walk.seen.givenBack++;
    walk.lost.delete(key);
  }
}

/** Notes what the executions that one step ended took. */
function noteEnds(
  walk: Walk,
  before: WorkflowRun,
  run: WorkflowRun,
  cut = false,
): void {
  before.executions.forEach(({ node, state }, i) => {
    const past = walk.past[i];
    if (!past || state === "ended" || run.executions[i]?.state !== "ended") {
      return;
    }
    if (cut) {
      past.branch = false;
      return;
    }
    past.ended = ++walk.clock;
    past.took = run.arrivals
      .slice(before.arrivals.length)
      .filter((a) => a.from === node)
      .map((a) => a.to);
    past.could = new Set(
      [...reachable(run.graph, node)].filter((at) => joinsAll(run.graph, at)),
    );
  });
  noteStarts(walk, run);
}

/** Whether work that went to `node` after `since` may still come from there. */
function pending(
  walk: Walk,
  run: WorkflowRun,
  node: string,
  since: number,
  seen = new Set<string>(),
): boolean {
  if (run.arrivals.some((a) => a.to === node)) return true;
  if (active(run).some((e) => e.node === node)) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  return walk.past.some(
    (f) =>
      f.node === node &&
      f.started > since &&
      f.took.some((next) => pending(walk, run, next, since, seen)),
  );
}

/**
 * What still counts after a revision: a join that was one all along, and that no
 * edge the execution took leads to only now with its work still to come. A node
 * that ran before the join last started may also stop leading there: one that
 * ran since may not, unless the join is made `some`.
 */
function noteRevision(walk: Walk, run: WorkflowRun, graph: Graph): void {
  const old = run.graph;
  const lastStart = (at: string): number =>
    walk.past.findLast((e) => e.node === at)?.started ?? 0;
  for (const past of walk.past) {
    past.could = new Set(
      [...past.could].filter(
        (at) =>
          joinsAll(graph, at) &&
          (reaches(graph, past.node, at) || lastStart(at) < past.started) &&
          !past.took.some(
            (x) =>
              reaches(graph, x, at) &&
              !reaches(old, x, at) &&
              pending(walk, run, x, past.ended ?? 0),
          ),
      ),
    );
  }
  for (const [key, { at, from }] of walk.lost) {
    if (!reaches(graph, from, at)) walk.lost.delete(key);
  }
}

/** The nodes that ended and whose edges did not, in the end, lead to `at`. */
function turnedAway(walk: Walk, graph: Graph, at: string): string[] {
  const memo = new Map<Past, boolean>();
  const arrived = (e: Past): boolean => {
    let found = memo.get(e);
    if (found === undefined) {
      found = e.took.some(
        (x) =>
          x === at ||
          walk.past.some(
            (f) =>
              f.node === x &&
              f.started > (e.ended ?? 0) &&
              // Work already in a node goes where that node takes it, however
              // the edges into it are drawn now. One that never counted for
              // this join turned nothing away.
              (arrived(f) ||
                (f.ended !== undefined &&
                  !f.could.has(at) &&
                  reaches(graph, x, at))),
          ),
      );
      memo.set(e, found);
    }
    return found;
  };
  return walk.past
    .filter((e) => e.branch && e.node !== at && e.could.has(at) && !arrived(e))
    .map((e) => e.node);
}

/**
 * The nodes on a way to `at` that an edge was taken to and that never took it
 * up: a fork's other branches do not make up for one of them.
 */
function neverTaken(walk: Walk, graph: Graph, at: string): string[] {
  const takenUp = (node: string, since: number): boolean =>
    walk.past.some((f) => f.node === node && f.started > since) ||
    walk.dropped.some((d) => d.node === node && d.when > since);
  return walk.past
    .filter((e) => e.branch && e.node !== at && e.could.has(at))
    .flatMap((e) =>
      e.took.filter(
        (x) => x !== at && reaches(graph, x, at) && !takenUp(x, e.ended ?? 0),
      ),
    );
}

const active = (run: WorkflowRun): Execution[] =>
  run.executions.filter((e) => e.state !== "ended");

function checkedStart(walk: Walk, before: WorkflowRun): WorkflowRun {
  const { run, started, dropped } = startDue(before);
  const { graph } = run;
  const byLoop = (node: string): boolean =>
    before.arrivals.some((a) => a.to === node && a.loop);
  const looped = started.filter((s) => byLoop(s.node));
  checkGivenBack(
    walk,
    run,
    looped.map((s) => s.node),
  );
  noteStarts(walk, run);
  for (const { at, arrivedFrom } of dropped) {
    for (const from of arrivedFrom) {
      walk.lost.set(`${at} ${from}`, { at, from });
    }
  }

  for (const { node } of looped) {
    walk.seen.loops++;
    for (const e of walk.past) {
      if (reaches(graph, node, e.node)) e.branch = false;
    }
    const stale = run.arrivals.filter(
      (a) => !a.loop && a.from !== undefined && reaches(graph, node, a.from),
    );
    expect(stale, `left over after ${node} started by a loop`).toEqual([]);
  }
  for (const { at } of dropped) {
    walk.dropped.push({ node: at, when: ++walk.clock });
  }
  for (const { node } of started) {
    // A loop starts its target without waiting for branches to arrive again.
    if (byLoop(node) || !joinsAll(graph, node)) continue;
    walk.seen.joins++;
    const away = turnedAway(walk, graph, node);
    expect(away, `join all ${node} started, turned away`).toEqual([]);
    const lost = neverTaken(walk, graph, node);
    expect(lost, `join all ${node} started, never run`).toEqual([]);
  }
  walk.seen.drops += dropped.length;

  const nodes = active(run).map((e) => e.node);
  expect(new Set(nodes).size, `active twice: ${nodes}`).toBe(nodes.length);
  if (started.length > 0) {
    expect(executionsUsed(run)).toBeLessThanOrEqual(maxExecutionsOf(graph));
  }
  return run;
}

/** Starts what is due and gives every `for_each` its items, until it rests. */
function settle(walk: Walk, from: WorkflowRun): WorkflowRun {
  let run = checkedStart(walk, from);
  for (const { node, state } of active(run)) {
    const found = run.graph.nodes.find((n) => n.id === node);
    if (state !== "running" || found?.kind !== "agent" || !found.forEach) {
      continue;
    }
    const before = run;
    if (!active(run).find((e) => e.node === node)?.items) {
      run = giveItems(run, node);
    }
    // With no items it ended, or is held for its owner.
    if (active(run).find((e) => e.node === node)?.state === "running") {
      run = startItems(run, node).run;
    }
    noteEnds(walk, before, run);
    // It ended at once, so what it led to may be due.
    if (!active(run).some((e) => e.node === node)) return settle(walk, run);
  }
  return run;
}

function itemStep(
  random: Random,
  walk: Walk,
  run: WorkflowRun,
  { node, items = [] }: Execution,
): WorkflowRun {
  const indexes = items.map((_, i) => i);
  const running = indexes.filter((i) => items[i]?.state === "running");
  const held = indexes.filter((i) => items[i]?.state === "held");
  expect(running.length + held.length, "a for_each hangs").toBeGreaterThan(0);

  if (running.length === 0 || (held.length > 0 && random.chance(0.3))) {
    const index = random.pick(held);
    if (items[index]?.heldFor !== "owner") {
      return releaseItem(run, node, index);
    }
    const decision = random.pick([
      { kind: "take", on: "pass" } as const,
      { kind: "fail" } as const,
      { kind: "again" } as const,
    ]);
    walk.seen.decisions++;
    try {
      return decideItem(run, node, index, decision);
    } catch (error) {
      if (!(error instanceof InvalidRunStepError)) throw error;
      return decideItem(run, node, index, { kind: "fail" });
    }
  }
  const index = random.pick(running);
  if (random.chance(0.2)) {
    walk.seen.heldItems++;
    const reason = random.pick(["owner", "answer", "approval"] as const);
    return holdItem(run, node, index, reason);
  }
  if (random.chance(0.15)) {
    walk.seen.failedItems++;
    return failItem(run, node, index, "boom");
  }
  const outcome = run.graph.nodes.find((n) => n.id === node);
  const outcomes = outcome?.kind === "agent" ? outcome.outcomes : [];
  return finishItem(run, node, index, random.pick(outcomes));
}

function nodeStep(
  random: Random,
  walk: Walk,
  run: WorkflowRun,
  execution: Execution,
): { run: WorkflowRun; cut?: boolean } {
  const { node, state, heldFor, items, outputs } = execution;
  const found = run.graph.nodes.find((n) => n.id === node);
  if (found?.kind !== "agent") throw new Error(`no agent node ${node}`);

  if (state === "running") {
    if (items) return { run: itemStep(random, walk, run, execution) };
    if (random.chance(0.08)) return { run: failNode(run, node, "boom") };
    if (random.chance(0.1)) {
      const reason = random.pick(["owner", "answer", "approval"] as const);
      return { run: holdNode(run, node, reason) };
    }
    return { run: finishNode(run, node, random.pick(found.outcomes)) };
  }
  if (heldFor !== "owner") return { run: releaseNode(run, node) };

  const lists = { results: [], left_out: [] };
  const empty = found.forEach?.allowFailedItems
    ? { ...lists, failed_items: [] }
    : lists;
  const choices: Decision[] = [{ kind: "again" }, { kind: "skip" }];
  const ons = run.graph.edges.filter((e) => e.from === node).map((e) => e.on);
  for (const on of new Set(ons)) {
    const due = found.forEach && outputs === undefined && on !== "error";
    choices.push(
      due ? { kind: "take", on, outputs: empty } : { kind: "take", on },
    );
  }
  const decision: Decision = random.chance(0.05)
    ? { kind: "end" }
    : random.pick(choices);
  walk.seen.decisions++;
  try {
    const cut = decision.kind === "again" || decision.kind === "end";
    return { run: decideNode(run, node, decision), cut };
  } catch (error) {
    if (!(error instanceof InvalidRunStepError)) throw error;
    return { run: decideNode(run, node, { kind: "skip" }) };
  }
}

type Kind = "unchanged" | "raised" | "reshaped";

/**
 * Mostly where a rule is at stake: the cap is raised while it holds a node back,
 * and the marks of a drop or a round are revised at once.
 */
function revisionDue(random: Random, run: WorkflowRun): Kind | undefined {
  // Not read from the arrivals: a run that lost them here must be raised too.
  const capped = executionsUsed(run) >= maxExecutionsOf(run.graph);
  if (capped && random.chance(0.5)) return "raised";
  const left = run.marks.some((m) => m.via !== undefined && m.via !== m.at);
  if (left && random.chance(0.8)) return "unchanged";
  // A branch has turned away from a join that waits: draw its other ways.
  const away = run.marks.some((m) => joinsAll(run.graph, m.at));
  if (away && random.chance(0.15)) return "reshaped";
  if (!random.chance(0.2)) return undefined;
  return random.pick(["unchanged", "raised", "reshaped"] as const);
}

function reshaped(random: Random, run: WorkflowRun, id: string) {
  const how = random.pick([without, rewired, detached, detached, withNew]);
  return how(random, run, id);
}

function maybeRevise(
  random: Random,
  walk: Walk,
  run: WorkflowRun,
  kind: Kind,
  id: string,
): WorkflowRun {
  const next =
    kind === "unchanged"
      ? run.graph
      : kind === "raised"
        ? raised(random, run)
        : reshaped(random, run, id);
  if (!next) return run;
  const revised = reviseRun(run, next, {
    by: kind === "unchanged" ? "agent" : "human",
    reason: "the plan changed",
    known,
  });
  if ("problems" in revised) return run;
  expectValid(revised.run.graph);
  walk.seen[kind]++;
  noteRevision(walk, run, revised.run.graph);
  return revised.run;
}

function walkRun(seed: number, seen: Seen): void {
  const random = mulberry32(seed);
  const graph = randomGraph(random);
  const list = Array.from({ length: random.int(0, 4) }, (_, i) => `item${i}`);
  const walk: Walk = {
    past: [],
    dropped: [],
    lost: new Map(),
    seen,
    clock: 0,
  };
  let run = settle(walk, startRun(graph, { list }));
  let waited = false;

  for (let step = 0; active(run).length > 0; step++) {
    expect(step, "the run does not end").toBeLessThan(MAX_STEPS);
    const before = run;
    const kind = revisionDue(random, run);
    if (kind) {
      run = maybeRevise(random, walk, run, kind, `m${step}`);
    } else if (random.chance(0.03)) {
      run = countExecutions(run, random.int(1, 3));
    } else {
      const execution = random.pick(active(run));
      const next = nodeStep(random, walk, run, execution);
      run = next.run;
      noteEnds(walk, before, run, next.cut);
    }
    const ran = run.executions.length;
    run = settle(walk, run);
    // A node that the cap held back starts once the cap is raised.
    if (waited && run.executions.length > ran) {
      seen.resumed++;
      waited = false;
    }
    waited ||=
      run.arrivals.length > 0 &&
      executionsUsed(run) >= maxExecutionsOf(run.graph);
  }

  expect(isOver(run), "the run hangs").toBe(true);
  expect(runResult(run)).toBeDefined();
  if (run.arrivals.length > 0) {
    seen.heldByCap++;
    const cap = maxExecutionsOf(run.graph);
    expect(executionsUsed(run), "the run hangs").toBeGreaterThanOrEqual(cap);
    expect(runResult(run)).not.toBe("success");
  }
}

describe("runs that mix revisions, for_each, loops, joins and a cap", () => {
  it("never hang or start a join all with a branch's work missing", () => {
    const seen: Seen = {
      unchanged: 0,
      raised: 0,
      reshaped: 0,
      decisions: 0,
      failedItems: 0,
      heldItems: 0,
      loops: 0,
      drops: 0,
      givenBack: 0,
      joins: 0,
      heldByCap: 0,
      resumed: 0,
    };
    for (let seed = 1; seed <= RUNS; seed++) {
      try {
        walkRun(seed, seen);
      } catch (cause) {
        const why = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`seed ${seed}: ${why}`, { cause });
      }
    }
    for (const [what, times] of Object.entries(seen)) {
      expect(times, what).toBeGreaterThan(20);
    }
  }, 5000);
});
