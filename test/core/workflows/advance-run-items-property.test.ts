// Lists in random graphs: the engine ends as the domain's own simulation does
// with the same outcomes, failures, canceled tasks and decisions on items.
import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import type { Attempt } from "../../../src/features/workflows/domain/model/attempt.ts";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import type { WorkflowRun } from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import {
  decideNode,
  holdNode,
} from "../../../src/features/workflows/domain/model/run-hold.ts";
import {
  decideItem,
  failItem,
  finishItem,
  holdItem,
  type ItemDecision,
} from "../../../src/features/workflows/domain/model/run-item-steps.ts";
import {
  giveItems,
  startItems,
} from "../../../src/features/workflows/domain/model/run-items.ts";
import { nestedVersions } from "../../../src/features/workflows/domain/model/run-nodes.ts";
import { runResult } from "../../../src/features/workflows/domain/model/run-result.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { mulberry32, randomGraph } from "./support/random-graphs.ts";

const RUNS = 1500;
const AT = "2027-01-01T00:00:00.000Z";
const owner = { agent: "builder", task: "t1" };

/** What the engine does by itself after a step: lists, places and starts. */
function onward(from: WorkflowRun): WorkflowRun {
  let run = startDue(from).run;
  for (const { node, state, items } of run.executions) {
    const found = run.graph.nodes.find((n) => n.id === node);
    if (state !== "running" || found?.kind !== "agent" || !found.forEach) {
      continue;
    }
    if (!items) run = giveItems(run, node);
    const now = run.executions.findLast((e) => e.node === node);
    if (now?.state === "running") run = startItems(run, node).run;
  }
  return JSON.stringify(run) === JSON.stringify(from) ? run : onward(run);
}

const seen = ({ executions, ends, arrivals }: WorkflowRun) => ({
  executions: executions.map((e) => ({
    node: e.node,
    number: e.number,
    state: e.state,
    outcome: e.outcome,
    items: e.items?.map(({ state, outcome, error, runs }) => ({
      state,
      outcome,
      error,
      runs,
    })),
  })),
  ends,
  arrivals,
});

async function drive(seed: number) {
  const random = mulberry32(seed);
  const drawn = randomGraph(random);
  const graph: Graph = {
    ...drawn,
    nodes: drawn.nodes.map((n) =>
      n.kind === "agent" ? { ...n, retry: 0 } : n,
    ),
  };
  const list = ["a", "b", "c", "d"].slice(0, random.int(0, 4));
  const w = runWorld();
  w.ownerTasks.put({ leftUsd: undefined });
  w.runs.open(
    {
      id: "r",
      ownerAgent: "builder",
      ownerTask: "t1",
      shape: { id: "s", version: 1 },
      made: "drawn",
      status: "open",
      counter: 0,
      startedAt: AT,
      state: startRun(graph, { list }),
    },
    {
      runId: "r",
      revision: 0,
      graph,
      parameters: { list },
      shapes: nestedVersions([]),
      by: "builder",
      why: "start",
      at: AT,
    },
  );
  const advance = () => w.advance.execute(new AdvanceRunCommand("r"));
  let sim = onward(startRun(graph, { list }));
  const done = { items: 0, held: 0 };
  await advance();

  for (let step = 0; step < 600; step++) {
    const open = w.runs
      .attempts("r")
      .filter((a: Attempt) => a.state === "running" || a.state === "held");
    const workable = open.filter((a) => {
      if (a.state === "held" || a.item === undefined) return true;
      const e = sim.executions.findLast((x) => x.node === a.node);
      return e?.items?.[a.item]?.state === "running";
    });
    if (workable.length === 0) break;
    const attempt = random.pick(workable);
    const { node, item, by } = attempt;
    const found = graph.nodes.find((n) => n.id === node);
    if (found?.kind !== "agent") throw new Error("not a step");
    const outcome = random.pick(found.outcomes);
    const why = `seed ${seed}, ${node} ${item ?? ""}`;
    if (attempt.state === "held") {
      const takes = sim.graph.edges.some(
        (e) => e.from === node && e.to !== "$owner",
      );
      const decision: ItemDecision | { readonly kind: "end" } = random.chance(
        0.05,
      )
        ? { kind: "end" }
        : item === undefined
          ? { kind: "again" }
          : random.pick<ItemDecision>([
              { kind: "take", on: outcome },
              { kind: "again" },
              { kind: "fail" },
            ]);
      let after: WorkflowRun;
      let chosen: Parameters<typeof decideNode>[2] | ItemDecision = decision;
      try {
        after =
          decision.kind === "end"
            ? decideNode(
                item === undefined ? sim : holdNode(sim, node, "owner"),
                node,
                decision,
              )
            : item === undefined
              ? decideNode(sim, node, { kind: "again" })
              : decideItem(sim, node, item, decision);
      } catch {
        // A cap, or no edge to take: what is always left.
        chosen = { kind: item === undefined ? "skip" : "fail" };
        after =
          item === undefined
            ? decideNode(sim, node, { kind: "skip" })
            : decideItem(sim, node, item, { kind: "fail" });
      }
      expect(takes || chosen, why).toBeTruthy();
      const answer = w.decide.execute(
        new DecideNodeCommand(owner, "r", node, chosen, {
          ...(item !== undefined && { item: item + 1 }),
        }),
      );
      expect(answer, why).toEqual({ kind: "decided" });
      sim = onward(after);
    } else if (by?.kind !== "task") {
      throw new Error(`${why}: no task`);
    } else if (random.chance(0.1)) {
      sim = onward(
        item === undefined
          ? failNode(sim, node, "boom")
          : failItem(sim, node, item, "boom"),
      );
      w.nodeTasks.set(by.id, { state: "failed", error: "boom" });
    } else if (item !== undefined && random.chance(0.15)) {
      sim = onward(holdItem(sim, node, item, "owner"));
      w.nodeTasks.set(by.id, { state: "canceled" });
      done.held++;
    } else {
      const agent = w.nodeTasks.state(by.id)?.agent ?? "";
      const answer = w.finishNode.execute(
        new FinishNodeCommand({ agent, task: by.id }, outcome),
      );
      expect(answer, why).toEqual({ kind: "stored" });
      w.nodeTasks.set(by.id, { state: "completed" });
      sim = onward(
        item === undefined
          ? finishNode(sim, node, outcome)
          : finishItem(sim, node, item, outcome),
      );
      if (item !== undefined) done.items++;
    }
    await advance();
  }
  return { sim, stored: w.runs.get("r"), done, w };
}

describe("advance-run: random graphs with lists", () => {
  it("ends as the domain's simulation does", async () => {
    const total = { items: 0, held: 0 };
    for (let seed = 1; seed <= RUNS; seed++) {
      const { sim, stored, done, w } = await drive(seed);
      if (!stored) throw new Error(`seed ${seed}: the run is gone`);
      expect(seen(stored.state), `seed ${seed}`).toEqual(seen(sim));
      expect(stored.result, `seed ${seed}`).toBe(runResult(sim));
      if (stored.status === "ended") {
        const working = [...w.nodeTasks.states.values()].filter(
          (t) => t.state === "working",
        );
        expect(working, `seed ${seed}`).toEqual([]);
      }
      total.items += done.items;
      total.held += done.held;
    }
    // Or the above says nothing about lists.
    expect(total.items).toBeGreaterThan(RUNS / 10);
    expect(total.held).toBeGreaterThan(RUNS / 50);
  }, 300_000);
});
