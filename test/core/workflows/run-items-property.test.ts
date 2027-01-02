import { describe, expect, it } from "vitest";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import {
  type Execution,
  executionsUsed,
  maxExecutionsOf,
  maxRunsOf,
  type WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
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
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { agent, edge, end, expectValid } from "./support/check.ts";

const RUNS = 300;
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

function drawGraph(random: Random): Graph {
  const errorEdge = random.chance(0.5);
  return {
    start: "f",
    parameters: [
      { name: "list", type: "list", description: "", required: false },
    ],
    nodes: [
      agent("f", {
        outcomes: ["good", "bad"],
        forEach: {
          over: { parameter: "list" },
          atOnce: random.int(1, 5),
          max: random.int(1, 20),
          allowFailedItems: random.chance(0.5),
        },
      }),
      end("done"),
    ],
    edges: [
      edge("f", "done", "good"),
      edge("f", "done", "bad"),
      ...(errorEdge ? [edge("f", "done", "error")] : []),
    ],
    ...(random.chance(0.3)
      ? { limits: { maxExecutions: random.int(2, 30) } }
      : {}),
  };
}

const node = (run: WorkflowRun): Execution => run.executions[0] as Execution;

/** One random change to an item that runs or is held. */
function step(run: WorkflowRun, random: Random): WorkflowRun {
  const items = node(run).items ?? [];
  const indexes = items.map((_, i) => i);
  const running = indexes.filter((i) => items[i]?.state === "running");
  const held = indexes.filter((i) => items[i]?.state === "held");
  // Nothing runs and nothing is held, so the node can never end.
  expect(running.length + held.length).toBeGreaterThan(0);

  if (running.length === 0 || (held.length > 0 && random.chance(0.3))) {
    const index = random.pick(held);
    const item = items[index];
    if (item?.heldFor !== "owner") return releaseItem(run, "f", index);
    const failed =
      !forEachOf(run).allowFailedItems &&
      items.some((i) => i.error !== undefined);
    const again =
      !failed &&
      item.runs < maxRunsOf(run.graph, "f") &&
      executionsUsed(run) < maxExecutionsOf(run.graph);
    return decideItem(
      run,
      "f",
      index,
      random.pick([
        { kind: "take", on: random.pick(["good", "bad"]) } as const,
        { kind: "fail" } as const,
        ...(again ? [{ kind: "again" } as const] : []),
      ]),
    );
  }
  const index = random.pick(running);
  if (random.chance(0.2)) {
    const reason = random.pick(["owner", "answer", "approval"] as const);
    return holdItem(run, "f", index, reason);
  }
  if (random.chance(0.15)) return failItem(run, "f", index, "boom");
  return finishItem(run, "f", index, random.pick(["good", "bad"]));
}

function forEachOf(run: WorkflowRun) {
  const found = run.graph.nodes[0];
  if (found?.kind !== "agent" || !found.forEach) throw new Error("no for_each");
  return found.forEach;
}

function play(seed: number): void {
  const random = mulberry32(seed);
  const graph = drawGraph(random);
  expectValid(graph);
  // Distinct, so that each one can be told apart in the outputs.
  const list = Array.from({ length: random.int(0, 25) }, (_, i) => `item${i}`);
  let run = giveItems(startDue(startRun(graph, { list })).run, "f");
  const { atOnce = 1, allowFailedItems } = forEachOf(run);

  for (let steps = 0; node(run).state === "running"; steps++) {
    expect(steps).toBeLessThan(MAX_STEPS);
    run = startItems(run, "f").run;
    const busy = node(run).items?.filter((i) => i.state === "running") ?? [];
    expect(busy.length).toBeLessThanOrEqual(atOnce);
    if (node(run).state === "running") run = step(run, random);
  }

  const { outputs, error, items = [] } = node(run);
  expect(
    items.filter((i) => i.state === "running" || i.state === "held"),
  ).toEqual([]);
  if (!outputs) {
    expect(allowFailedItems).toBe(false);
    expect(error).toBeDefined();
    return;
  }
  const {
    results = [],
    left_out = [],
    failed_items = [],
  } = outputs as {
    results?: { item: string }[];
    left_out?: string[];
    failed_items?: { item: string }[];
  };
  const seen = [
    ...results.map((r) => r.item),
    ...left_out,
    ...failed_items.map((f) => f.item),
  ];
  expect(seen.sort()).toEqual([...list].sort());
}

describe("for_each under random steps", () => {
  it("keeps to atOnce, loses no item and always ends", () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      try {
        play(seed);
      } catch (error) {
        throw new Error(`seed ${seed}: ${String(error)}`, { cause: error });
      }
    }
  });
});
