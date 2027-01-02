// The engine with a random world ends as the domain's own simulation does with
// the same outcomes: random graphs of agent nodes.
import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import type { WorkflowRun } from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import { nestedVersions } from "../../../src/features/workflows/domain/model/run-nodes.ts";
import { runResult } from "../../../src/features/workflows/domain/model/run-result.ts";
import {
  startDue,
  startRun,
} from "../../../src/features/workflows/domain/model/run-start.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { mulberry32, randomGraph } from "./support/random-graphs.ts";

const RUNS = 400;
const AT = "2027-01-01T00:00:00.000Z";

/** Without `for_each`, and with no second try, which the simulation has not. */
function agentsOnly(graph: Graph): Graph {
  const nodes = graph.nodes.map((n) => {
    if (n.kind !== "agent") return n;
    const { forEach: _, ...node } = n;
    return { ...node, retry: 0 };
  });
  return { ...graph, nodes };
}

const seen = ({ executions, ends, arrivals, dropped }: WorkflowRun) => ({
  executions: executions.map(({ node, number, state, outcome, error }) => ({
    node,
    number,
    state,
    outcome,
    error,
  })),
  ends,
  arrivals,
  dropped,
});

async function drive(seed: number) {
  const random = mulberry32(seed);
  const graph = agentsOnly(randomGraph(random));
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
      state: startRun(graph, {}),
    },
    {
      runId: "r",
      revision: 0,
      graph,
      parameters: {},
      shapes: nestedVersions([]),
      by: "builder",
      why: "start",
      at: AT,
    },
  );
  const advance = () => w.advance.execute(new AdvanceRunCommand("r"));
  let simulated = startDue(startRun(graph, {})).run;
  await advance();

  for (let step = 0; step < 500; step++) {
    const running = simulated.executions.filter((e) => e.state === "running");
    if (running.length === 0) break;
    const { node } = random.pick(running);
    const task = w.runs
      .attempts("r")
      .findLast((a) => a.node === node && a.state === "running")?.by?.id;
    if (!task) throw new Error(`seed ${seed}: ${node} has no task`);
    if (random.chance(0.1)) {
      simulated = startDue(failNode(simulated, node, "boom")).run;
      w.nodeTasks.set(task, { state: "failed", error: "boom" });
    } else {
      const found = graph.nodes.find((n) => n.id === node);
      if (found?.kind !== "agent") throw new Error("not an agent node");
      const outcome = random.pick(found.outcomes);
      const agent = w.nodeTasks.state(task)?.agent ?? "";
      const answer = w.finishNode.execute(
        new FinishNodeCommand({ agent, task }, outcome),
      );
      expect(answer).toEqual({ kind: "stored" });
      w.nodeTasks.set(task, { state: "completed" });
      simulated = startDue(finishNode(simulated, node, outcome)).run;
    }
    await advance();
  }
  return { simulated, stored: w.runs.get("r") };
}

describe("advance-run: random graphs", () => {
  it("ends as the domain's simulation does", async () => {
    let ended = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      const { simulated, stored } = await drive(seed);
      if (!stored) throw new Error(`seed ${seed}: the run is gone`);
      expect(seen(stored.state), `seed ${seed}`).toEqual(seen(simulated));
      expect(stored.result, `seed ${seed}`).toBe(runResult(simulated));
      if (stored.status === "ended") ended++;
    }
    // The rest wait for their owner, as the simulation does.
    expect(ended).toBeGreaterThan(RUNS / 4);
  }, 60_000);
});
