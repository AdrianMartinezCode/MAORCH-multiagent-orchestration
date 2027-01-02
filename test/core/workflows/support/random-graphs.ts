// Random valid graphs for the property tests of runs.

import {
  type Graph,
  type GraphEdge,
  type GraphNode,
  OWNER,
} from "../../../../src/features/workflows/domain/model/graph.ts";
import { checkGraph } from "../../../../src/features/workflows/domain/model/graph-check.ts";
import { agent, edge, end } from "./check.ts";
import { known } from "./graphs.ts";

export type Random = {
  readonly chance: (p: number) => boolean;
  readonly int: (min: number, max: number) => number;
  readonly pick: <T>(items: readonly T[]) => T;
};

export function mulberry32(seed: number): Random {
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

export const join = (random: Random) => (random.chance(0.5) ? "all" : "some");

export const unique = (edges: readonly GraphEdge[]): GraphEdge[] => [
  ...new Map(edges.map((e) => [`${e.from} ${e.to} ${e.on}`, e])).values(),
];

const reached = new WeakMap<Graph, Map<string, Set<string>>>();

/** What forward edges lead to from `from`, `from` included. */
export function reachable(graph: Graph, from: string): Set<string> {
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

export const reaches = (graph: Graph, a: string, b: string): boolean =>
  reachable(graph, a).has(b);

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

export function randomGraph(random: Random): Graph {
  for (let tries = 0; tries < 200; tries++) {
    const graph = drawGraph(random);
    if (checkGraph(graph, known).length === 0) return graph;
  }
  throw new Error("no valid graph drawn");
}
