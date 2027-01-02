// Random walks over every outcome of each default shape, with the domain's own
// functions: each end is reached, every run stops, and no node starts without
// an input that it needs.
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
import { finishNode } from "../../../src/features/workflows/domain/model/run-finish.ts";
import { missingInputs } from "../../../src/features/workflows/domain/model/run-inputs.ts";
import { finishItem } from "../../../src/features/workflows/domain/model/run-item-steps.ts";
import {
  giveItems,
  startItems,
} from "../../../src/features/workflows/domain/model/run-items.ts";
import { isOver } from "../../../src/features/workflows/domain/model/run-result.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";

const RUNS = 600;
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

/** One step of the run: one running node or item ends with any outcome. */
function step(run: WorkflowRun, pick: Pick): WorkflowRun | undefined {
  const running = activeExecutions(run).filter((e) => e.state === "running");
  if (running.length === 0) return undefined;
  const execution = pick(running);
  const node = run.graph.nodes.find((n) => n.id === execution.node);
  if (!node || node.kind === "end") throw new Error("nothing to run");
  if (!execution.items) expect(missingInputs(run, node, [])).toEqual([]);
  if (node.kind !== "agent" || !node.forEach) {
    const outputs = valuesFor(GraphNode.outputsOf(node), pick);
    return startDue(finishNode(run, node.id, pick(node.outcomes), outputs)).run;
  }
  let next = run;
  if (!execution.items) {
    next = giveItems(next, node.id);
  } else {
    const index = execution.items.findIndex((i) => i.state === "running");
    const outputs = valuesFor(node.outputs ?? [], pick);
    next = finishItem(next, node.id, index, pick(node.outcomes), outputs);
  }
  const still = activeExecutions(next).some((e) => e.node === node.id);
  return startDue(still ? startItems(next, node.id).run : next).run;
}

function walk(graph: Graph, seed: number): WorkflowRun {
  const pick = picker(seed);
  let run = startDue(startRun(graph, parametersOf(graph, pick))).run;
  for (let i = 0; i < MAX_STEPS; i++) {
    const next = step(run, pick);
    if (!next) return run;
    run = next;
  }
  throw new Error(`seed ${seed} did not stop in ${MAX_STEPS} steps`);
}

describe("random walks of the default shapes", () => {
  it.each(drafts)("$name reaches each end and always stops", ({ graph }) => {
    const reached = new Set<string>();
    for (let seed = 1; seed <= RUNS; seed++) {
      const run = walk(graph, seed);
      expect(isOver(run)).toBe(true);
      expect(run.ends.length).toBeGreaterThan(0);
      for (const end of run.ends) reached.add(end);
      for (const node of graph.nodes) {
        const runs = run.executions.filter((e) => e.node === node.id).length;
        expect(runs).toBeLessThanOrEqual(
          node.kind !== "end" ? (node.maxRuns ?? 4) : 0,
        );
      }
    }
    const ends = graph.nodes.filter((n) => n.kind === "end").map((n) => n.id);
    expect([...reached].sort()).toEqual(ends.sort());
  });
});
