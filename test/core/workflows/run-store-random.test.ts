// Random runs, stored and read back after every step, by the in-memory fake and
// by SQLite.

import { describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteRunRepository } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-run.repository.ts";
import { InvalidRunStepError } from "../../../src/features/workflows/domain/errors/invalid-run-step.error.ts";
import {
  type Graph,
  GraphNode,
  type GraphValue,
} from "../../../src/features/workflows/domain/model/graph.ts";
import {
  activeExecutions,
  countExecutions,
  type Execution,
  executionsUsed,
  maxExecutionsOf,
  type RunValues,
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
import { reviseRun } from "../../../src/features/workflows/domain/model/run-revision.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import type { RunRepository } from "../../../src/features/workflows/ports/out/run.repository.ts";
import { InMemoryRunRepository } from "../fakes/in-memory-run.repository.ts";
import { known } from "./support/graphs.ts";
import {
  mulberry32,
  type Random,
  randomGraph,
} from "./support/random-graphs.ts";
import { graphRevision, storedRun } from "./support/stored-runs.ts";

const RUNS = 300;
const MAX_STEPS = 400;

const stores: [string, () => { repo: RunRepository; close: () => void }][] = [
  [
    "InMemoryRunRepository",
    () => ({ repo: new InMemoryRunRepository(), close: () => {} }),
  ],
  [
    "SqliteRunRepository",
    () => {
      const db = openDatabase(":memory:");
      return { repo: new SqliteRunRepository(db), close: () => db.close() };
    },
  ],
];

/** A JSON value; `__proto__` and `constructor` are own keys, as parsed. */
function value(random: Random): GraphValue {
  return JSON.parse(
    random.pick([
      "null",
      "0",
      "-1.5",
      "true",
      '""',
      '"a \\"quoted\\" \\u0000 text"',
      '[1,[null,"x"]]',
      '{"__proto__":{"a":1},"constructor":"c"}',
      '{"constructor":{"__proto__":null},"b":[]}',
    ]),
  );
}

const outputsFor = (random: Random, node: GraphNode): RunValues =>
  Object.fromEntries(
    GraphNode.outputsOf(node).map(({ name }) => [name, value(random)]),
  );

/** Every agent node declares one output. */
function withOutputs(graph: Graph): Graph {
  const nodes = graph.nodes.map((n) =>
    n.kind === "agent"
      ? { ...n, outputs: [{ name: "data", type: "json" as const }] }
      : n,
  );
  return { ...graph, nodes };
}

function nodeOf(run: WorkflowRun, id: string) {
  const found = run.graph.nodes.find((n) => n.id === id);
  if (found?.kind !== "agent") throw new Error(`no agent node ${id}`);
  return found;
}

function itemStep(
  random: Random,
  run: WorkflowRun,
  { node, items = [] }: Execution,
): WorkflowRun {
  const index = random.int(0, Math.max(items.length - 1, 0));
  const item = items[index];
  if (item?.state === "held") {
    if (item.heldFor !== "owner") return releaseItem(run, node, index);
    return decideItem(
      run,
      node,
      index,
      random.pick([{ kind: "again" } as const, { kind: "fail" } as const]),
    );
  }
  if (random.chance(0.3)) {
    const reason = random.pick(["owner", "answer", "approval"] as const);
    return holdItem(run, node, index, reason);
  }
  if (random.chance(0.15)) return failItem(run, node, index, "boom");
  const found = nodeOf(run, node);
  const outputs = Object.fromEntries(
    (found.outputs ?? []).map(({ name }) => [name, value(random)]),
  );
  return finishItem(run, node, index, random.pick(found.outcomes), outputs);
}

function nodeStep(
  random: Random,
  run: WorkflowRun,
  execution: Execution,
): WorkflowRun {
  const { node, state, heldFor, items, outputs } = execution;
  const found = nodeOf(run, node);
  if (found.forEach && state === "running") {
    if (!items) return giveItems(run, node);
    if (items.some((i) => i.state === "waiting") && random.chance(0.4)) {
      return startItems(run, node).run;
    }
    return itemStep(random, run, execution);
  }
  if (state === "running") {
    if (random.chance(0.08)) return failNode(run, node, "boom");
    if (random.chance(0.1)) {
      const reason = random.pick(["owner", "answer", "approval"] as const);
      return holdNode(run, node, reason);
    }
    const outcome = random.pick(found.outcomes);
    return finishNode(run, node, outcome, outputsFor(random, found));
  }
  if (heldFor !== "owner") return releaseNode(run, node);
  if (random.chance(0.05)) return decideNode(run, node, { kind: "end" });
  const lists = { results: [], left_out: [] };
  const empty = found.forEach?.allowFailedItems
    ? { ...lists, failed_items: [] }
    : lists;
  const taken = found.forEach ? empty : outputsFor(random, found);
  const choices: Decision[] = [{ kind: "again" }, { kind: "skip" }];
  for (const e of run.graph.edges) {
    if (e.from !== node) continue;
    choices.push(
      outputs === undefined && e.on !== "error"
        ? { kind: "take", on: e.on, outputs: taken }
        : { kind: "take", on: e.on },
    );
  }
  return decideNode(run, node, random.pick(choices));
}

function step(random: Random, run: WorkflowRun): WorkflowRun {
  const capped = executionsUsed(run) >= maxExecutionsOf(run.graph);
  if (random.chance(capped ? 0.4 : 0.1)) {
    const most = run.graph.limits?.maxExecutions;
    const graph =
      most === undefined
        ? run.graph
        : { ...run.graph, limits: { maxExecutions: most + random.int(1, 5) } };
    const revised = reviseRun(run, graph, {
      by: "human",
      reason: "the plan changed",
      known,
    });
    if (!("problems" in revised)) return revised.run;
  }
  if (random.chance(0.04)) return countExecutions(run, random.int(1, 2));
  const active = activeExecutions(run);
  if (active.length === 0) return startDue(run).run;
  if (random.chance(0.3)) return startDue(run).run;
  return nodeStep(random, run, random.pick(active));
}

type Seen = Record<
  | "heldItems"
  | "queuedItems"
  | "marksVia"
  | "countedElsewhere"
  | "stopped"
  | "dropped"
  | "leftOut"
  | "revision",
  number
>;

function note(seen: Seen, run: WorkflowRun): void {
  const items = run.executions.flatMap((e) => e.items ?? []);
  if (items.some((i) => i.state === "held")) seen.heldItems++;
  if (items.some((i) => i.queued)) seen.queuedItems++;
  if (run.marks.some((m) => m.via !== undefined)) seen.marksVia++;
  if (run.countedElsewhere > 0) seen.countedElsewhere++;
  if (run.stopped) seen.stopped++;
  if (run.dropped.length > 0) seen.dropped++;
  if (run.executions.some((e) => e.leftOut?.length)) seen.leftOut++;
  if (run.revision > 0) seen.revision++;
}

function walk(repo: RunRepository, seed: number, seen: Seen): void {
  const random = mulberry32(seed);
  const graph = withOutputs(randomGraph(random));
  const list = Array.from({ length: random.int(0, 4) }, () => value(random));
  const id = `r${seed}`;
  let state = startRun(graph, { list });
  repo.open(storedRun({ id, state }), graphRevision(id, 0, state));

  for (let at = 0; at < MAX_STEPS; at++) {
    // Nothing moves and nothing starts: the run is at rest for good.
    if (
      activeExecutions(state).length === 0 &&
      startDue(state).run.executions.length === state.executions.length
    ) {
      return;
    }
    let next: WorkflowRun;
    try {
      next = step(random, state);
    } catch (error) {
      if (!(error instanceof InvalidRunStepError)) throw error;
      continue;
    }
    const before = repo.get(id);
    if (!before) throw new Error("the run is gone");
    if (next.revision > state.revision) {
      repo.addGraph(graphRevision(id, next.revision, next));
    }
    state = next;
    expect(repo.save({ ...before, state })).toBe(true);
    const read = repo.get(id);
    expect(read?.counter).toBe(before.counter + 1);
    expect(read?.state).toEqual(state);
    note(seen, state);
  }
}

describe.each(stores)("%s with random runs", (_, open) => {
  it("reads back after every step what was written", () => {
    const seen: Seen = {
      heldItems: 0,
      queuedItems: 0,
      marksVia: 0,
      countedElsewhere: 0,
      stopped: 0,
      dropped: 0,
      leftOut: 0,
      revision: 0,
    };
    const store = open();
    try {
      for (let seed = 1; seed <= RUNS; seed++) {
        try {
          walk(store.repo, seed, seen);
        } catch (cause) {
          const why = cause instanceof Error ? cause.message : String(cause);
          throw new Error(`seed ${seed}: ${why}`, { cause });
        }
      }
    } finally {
      store.close();
    }
    for (const [what, times] of Object.entries(seen)) {
      expect(times, what).toBeGreaterThan(0);
    }
  }, 300_000);
});
