// Random walks over every outcome of each default shape, with the domain's own
// functions: each end is reached, each outcome is taken, every run stops, and no
// node starts without an input that it needs.
import { describe, expect, it } from "vitest";
import { FsDefaultShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";
import {
  type Graph,
  GraphNode,
  type GraphOutput,
  type GraphValue,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  activeExecutions,
  type RunValues,
  type WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import { missingInputs } from "../../../src/features/workflows/domain/model/run-inputs.ts";
import {
  failItem,
  finishItem,
} from "../../../src/features/workflows/domain/model/run-item-steps.ts";
import {
  giveItems,
  startItems,
} from "../../../src/features/workflows/domain/model/run-items.ts";
import { isOver } from "../../../src/features/workflows/domain/model/run-result.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

const RUNS = 2000;
const MAX_STEPS = 200;

const drafts = new FsDefaultShapeReader()
  .all()
  .flatMap((f) => ("draft" in f ? [f.draft] : []));

type Pick = <T>(items: readonly T[]) => T;

function picker(seed: number): Pick {
  let state = seed;
  return <T>(items: readonly T[]): T => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const next = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return items[Math.floor(next * items.length)] as T;
  };
}

function valuesFor(outputs: readonly GraphOutput[], pick: Pick): RunValues {
  const of: Record<GraphOutput["type"], readonly GraphValue[]> = {
    text: ["x"],
    number: [1],
    boolean: [true, false],
    list: [[], ["y"]],
    json: [{}],
  };
  return Object.fromEntries(outputs.map((o) => [o.name, pick(of[o.type])]));
}

function parametersOf(graph: Graph, pick: Pick): RunValues {
  return Object.fromEntries(
    (graph.parameters ?? []).map((p) => [
      p.name,
      p.name === "reviews"
        ? pick([["one"], ["one", "two"]])
        : (p.default ?? "x"),
    ]),
  );
}

type Walking = {
  /** `<node>:<outcome>` of each outcome that a walk took. */
  readonly taken?: Set<string>;
  /** When given, each node and item fails the first time it runs. */
  readonly failed?: Set<string>;
};

/** Whether `key` is to fail now: only once, and only in a failing walk. */
function failsNow({ failed }: Walking, key: string): boolean {
  if (!failed || failed.has(key)) return false;
  failed.add(key);
  return true;
}

/** One step of the run: one running node or item ends with any outcome. */
function step(
  run: WorkflowRun,
  pick: Pick,
  walking: Walking,
): WorkflowRun | undefined {
  const running = activeExecutions(run).filter((e) => e.state === "running");
  if (running.length === 0) return undefined;
  const execution = pick(running);
  const node = run.graph.nodes.find((n) => n.id === execution.node);
  if (!node || node.kind === "end") throw new Error("nothing to run");
  if (!execution.items) expect(missingInputs(run, node, [])).toEqual([]);
  if ((node.kind !== "agent" && node.kind !== "workflow") || !node.forEach) {
    if (failsNow(walking, node.id)) {
      return startDue(failNode(run, node.id, "boom")).run;
    }
    const outputs = valuesFor(GraphNode.outputsOf(node), pick);
    const outcome = pick(node.outcomes);
    walking.taken?.add(`${node.id}:${outcome}`);
    return startDue(finishNode(run, node.id, outcome, outputs)).run;
  }
  let next = run;
  if (!execution.items) {
    next = giveItems(next, node.id);
  } else {
    const index = execution.items.findIndex((i) => i.state === "running");
    if (failsNow(walking, `${node.id}:item ${index}`)) {
      next = failItem(next, node.id, index, "boom");
    } else {
      const outputs = valuesFor(node.outputs ?? [], pick);
      const outcome = pick(node.outcomes);
      walking.taken?.add(`${node.id}:${outcome}`);
      next = finishItem(next, node.id, index, outcome, outputs);
    }
  }
  const still = activeExecutions(next).some((e) => e.node === node.id);
  return startDue(still ? startItems(next, node.id).run : next).run;
}

function walk(graph: Graph, seed: number, walking: Walking = {}): WorkflowRun {
  const pick = picker(seed);
  let run = startDue(startRun(graph, parametersOf(graph, pick))).run;
  for (let i = 0; i < MAX_STEPS; i++) {
    const next = step(run, pick, walking);
    if (!next) return run;
    run = next;
  }
  throw new Error(`seed ${seed} did not stop in ${MAX_STEPS} steps`);
}

/** The most executions of a node in one run. */
function mostRuns(shape: string, node: Graph["nodes"][number]): number {
  if (node.kind === "end") return 0;
  if (shape === "bug-hunt" && node.id === "merge") return 5;
  return node.maxRuns ?? 4;
}

describe("random walks of the default shapes", () => {
  it("walks bug-hunt and bug-hunt-package", () => {
    expect(drafts.map((d) => d.name)).toEqual(
      expect.arrayContaining(["bug-hunt", "bug-hunt-package"]),
    );
  });

  it.each(drafts)(
    "$name reaches each end, takes each outcome and always stops",
    ({ name, graph }) => {
      const reached = new Set<string>();
      const taken = new Set<string>();
      for (let seed = 1; seed <= RUNS; seed++) {
        const run = walk(graph, seed, { taken });
        // A run stops at an end, or held by an edge that leads to the owner.
        const held = activeExecutions(run).filter((e) => e.state === "held");
        if (held.length === 0) {
          expect(isOver(run)).toBe(true);
          expect(run.ends.length).toBeGreaterThan(0);
        } else {
          const toOwner = graph.edges.filter((e) => e.to === "$owner");
          expect(toOwner.map((e) => e.from)).toEqual(
            expect.arrayContaining(held.map((e) => e.node)),
          );
        }
        for (const end of run.ends) reached.add(end);
        for (const node of graph.nodes) {
          const runs = run.executions.filter((e) => e.node === node.id).length;
          expect(runs).toBeLessThanOrEqual(mostRuns(name, node));
        }
      }
      const ends = graph.nodes.filter((n) => n.kind === "end").map((n) => n.id);
      expect([...reached].sort()).toEqual(ends.sort());
      const outcomes = graph.nodes.flatMap((n) =>
        n.kind === "end" ? [] : n.outcomes.map((o) => `${n.id}:${o}`),
      );
      expect([...taken].sort()).toEqual(outcomes.sort());
    },
    300_000,
  );

  it("ends bug-hunt as reported, or holds it, when all fails once", () => {
    const graph = drafts.find((d) => d.name === "bug-hunt")?.graph;
    expect(graph).toBeDefined();
    if (!graph) return;
    for (let seed = 1; seed <= RUNS; seed++) {
      const run = walk(graph, seed, { failed: new Set() });
      const held = activeExecutions(run).some((e) => e.state === "held");
      expect(run.ends.includes("reported") || held, `seed ${seed}`).toBe(true);
      if (isOver(run)) expect(run.ends.length).toBeGreaterThan(0);
    }
  }, 300_000);

  it.each(["onboard-repo", "eval-review", "eval-investigate"])(
    "ends %s, or holds it, when all fails once",
    (name) => {
      const graph = drafts.find((d) => d.name === name)?.graph;
      expect(graph).toBeDefined();
      if (!graph) return;
      for (let seed = 1; seed <= RUNS; seed++) {
        const run = walk(graph, seed, { failed: new Set() });
        const held = activeExecutions(run).some((e) => e.state === "held");
        expect(run.ends.length > 0 || held, `seed ${seed}`).toBe(true);
        if (isOver(run)) expect(run.ends.length).toBeGreaterThan(0);
      }
    },
    300_000,
  );
});

describe("the review outputs of the default shapes", () => {
  it.each(["quick-change", "dev-change", "verify-change"])(
    "%s gives left_out of review wherever it gives another output of it",
    (shape) => {
      const graph = drafts.find((d) => d.name === shape)?.graph;
      const reviewing = (graph?.nodes ?? []).flatMap((n) =>
        n.kind === "end" && n.outputs?.some((o) => o.node === "review")
          ? [n]
          : [],
      );

      expect(reviewing).not.toEqual([]);
      for (const end of reviewing) {
        expect(end.outputs, end.id).toContainEqual(
          expect.objectContaining({
            name: "left_out",
            node: "review",
            output: "left_out",
          }),
        );
      }
    },
  );
});
