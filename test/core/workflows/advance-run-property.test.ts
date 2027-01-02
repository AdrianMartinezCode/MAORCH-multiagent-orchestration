// The engine with a random world ends as the domain's own simulation does with
// the same outcomes: random graphs of agent nodes and of steps of the owner,
// and held steps that a random owner decides.
import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import type { WorkflowRun } from "../../../src/features/workflows/domain/model/run.ts";
import {
  failNode,
  finishNode,
} from "../../../src/features/workflows/domain/model/run-finish.ts";
import {
  type Decision,
  decideNode,
} from "../../../src/features/workflows/domain/model/run-hold.ts";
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
const owner = { agent: "builder", task: "t1" };

type Random = ReturnType<typeof mulberry32>;

/** Who does the nodes, and whether somebody decides the held ones. */
type Mode = { readonly ownerShare: number; readonly decides: boolean };

/** Without `for_each`, and with no second try, which the simulation has not. */
function withoutItems(graph: Graph, random: Random, mode: Mode): Graph {
  const nodes = graph.nodes.map((n) => {
    if (n.kind !== "agent") return n;
    const { forEach: _, ...node } = n;
    const mine = mode.ownerShare > 0 && random.chance(mode.ownerShare);
    return { ...node, retry: 0, ...(mine && { agent: "$owner" }) };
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

/** A decision that the domain takes: a random one, or `skip`. */
function decision(
  run: WorkflowRun,
  node: string,
  random: Random,
): { readonly decided: Decision; readonly after: WorkflowRun } {
  const ons = run.graph.edges
    .filter((e) => e.from === node && e.to !== "$owner")
    .map((e) => e.on);
  const wanted: Decision = random.chance(0.05)
    ? { kind: "end" }
    : random.chance(0.3)
      ? { kind: "again" }
      : ons.length > 0 && random.chance(0.6)
        ? { kind: "take", on: random.pick(ons) }
        : { kind: "skip" };
  try {
    return { decided: wanted, after: decideNode(run, node, wanted) };
  } catch {
    const skip: Decision = { kind: "skip" };
    return { decided: skip, after: decideNode(run, node, skip) };
  }
}

async function drive(seed: number, mode: Mode) {
  const random = mulberry32(seed);
  const graph = withoutItems(randomGraph(random), random, mode);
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
  const done = { owned: 0, decided: 0 };
  await advance();

  for (let step = 0; step < 500; step++) {
    const attempts = w.runs.attempts("r");
    const attemptOf = (node: string) =>
      attempts.findLast((a) => a.node === node && a.state !== "ended");
    // A step of the owner may wait for another one of it.
    const open = simulated.executions.filter((e) =>
      e.state === "running"
        ? attemptOf(e.node)?.state === "running"
        : mode.decides && e.state === "held",
    );
    if (open.length === 0) break;
    const { node, state } = random.pick(open);
    const by = attemptOf(node)?.by;
    const found = graph.nodes.find((n) => n.id === node);
    if (found?.kind !== "agent") throw new Error("not an agent node");
    if (state === "held") {
      const { decided, after } = decision(simulated, node, random);
      const answer = w.decide.execute(
        new DecideNodeCommand(owner, "r", node, decided),
      );
      expect(answer, `seed ${seed}`).toEqual({ kind: "decided" });
      simulated = startDue(after).run;
      done.decided++;
    } else if (by?.kind === "message") {
      const outcome = random.pick(found.outcomes);
      const answer = w.finishNode.execute(
        new FinishNodeCommand(owner, outcome, {}, { node }),
      );
      expect(answer, `seed ${seed}`).toEqual({ kind: "stored" });
      simulated = startDue(finishNode(simulated, node, outcome)).run;
      done.owned++;
    } else if (by?.kind !== "task") {
      throw new Error(`seed ${seed}: ${node} has no task`);
    } else if (random.chance(0.1)) {
      simulated = startDue(failNode(simulated, node, "boom")).run;
      w.nodeTasks.set(by.id, { state: "failed", error: "boom" });
    } else {
      const outcome = random.pick(found.outcomes);
      const agent = w.nodeTasks.state(by.id)?.agent ?? "";
      const answer = w.finishNode.execute(
        new FinishNodeCommand({ agent, task: by.id }, outcome),
      );
      expect(answer).toEqual({ kind: "stored" });
      w.nodeTasks.set(by.id, { state: "completed" });
      simulated = startDue(finishNode(simulated, node, outcome)).run;
    }
    await advance();
  }
  return { simulated, stored: w.runs.get("r"), done };
}

async function compare(mode: Mode) {
  const total = { ended: 0, owned: 0, decided: 0 };
  for (let seed = 1; seed <= RUNS; seed++) {
    const { simulated, stored, done } = await drive(seed, mode);
    if (!stored) throw new Error(`seed ${seed}: the run is gone`);
    expect(seen(stored.state), `seed ${seed}`).toEqual(seen(simulated));
    expect(stored.result, `seed ${seed}`).toBe(runResult(simulated));
    if (stored.status === "ended") total.ended++;
    total.owned += done.owned;
    total.decided += done.decided;
  }
  return total;
}

describe("advance-run: random graphs", () => {
  it("ends as the domain's simulation does", async () => {
    const { ended } = await compare({ ownerShare: 0, decides: false });
    // The rest wait for their owner, as the simulation does.
    expect(ended).toBeGreaterThan(RUNS / 4);
  }, 60_000);

  it("does so with steps of the owner and with decisions", async () => {
    const total = await compare({ ownerShare: 0.3, decides: true });
    expect(total.ended).toBe(RUNS);
    expect(total.owned).toBeGreaterThan(RUNS / 4);
    expect(total.decided).toBeGreaterThan(RUNS / 4);
  }, 60_000);
});
