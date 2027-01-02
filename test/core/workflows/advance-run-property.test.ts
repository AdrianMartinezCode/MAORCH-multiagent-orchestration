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
  holdNode,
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
type Mode = {
  readonly ownerShare: number;
  readonly decides: boolean;
  /** How many agent nodes with no outputs become `human` ones. */
  readonly humanShare?: number;
};

/** Without `for_each`, and with no second try, which the simulation has not. */
function withoutItems(graph: Graph, random: Random, mode: Mode): Graph {
  const nodes = graph.nodes.map((n) => {
    if (n.kind !== "agent") return n;
    const { forEach: _, ...node } = n;
    const share = mode.humanShare ?? 0;
    if (share > 0 && !n.outputs?.length && random.chance(share)) {
      const { id, instructions, outcomes, join, maxRuns } = node;
      return {
        kind: "human" as const,
        id,
        instructions,
        outcomes,
        ...(join && { join }),
        ...(maxRuns !== undefined && { maxRuns }),
      };
    }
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
  allowed: (on: string) => boolean = () => true,
): { readonly decided: Decision; readonly after: WorkflowRun } {
  const ons = run.graph.edges
    .filter((e) => e.from === node && e.to !== "$owner" && allowed(e.on))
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

/** `again`, or `end` by chance and when a cap keeps the step from running. */
function stopOrAskAgain(run: WorkflowRun, node: string, random: Random) {
  const end: Decision = { kind: "end" };
  const again: Decision = { kind: "again" };
  if (!random.chance(0.2)) {
    try {
      return { decided: again, after: decideNode(run, node, again) };
    } catch {
      // A cap: only `end` is left.
    }
  }
  return { decided: end, after: decideNode(run, node, end) };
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
  const done = { owned: 0, decided: 0, answered: 0 };
  /** By node, the unclear answer that holds its human step. */
  const unclear = new Map<string, string>();
  /** The human steps held because their question was closed. */
  const dismissed = new Set<string>();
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
    if (found?.kind !== "agent" && found?.kind !== "human") {
      throw new Error("not a step");
    }
    if (state === "held") {
      // A human step that is held takes only what the person answered; after
      // an unclear answer any outcome, and the answer is its text.
      const text = unclear.get(node);
      const outcome = simulated.executions.findLast(
        (e) => e.node === node,
      )?.outcome;
      // A dismissed question leaves the owner `again` or `end`.
      const picked = dismissed.delete(node)
        ? stopOrAskAgain(simulated, node, random)
        : decision(
            simulated,
            node,
            random,
            found.kind === "agent"
              ? undefined
              : (on) => text !== undefined || on === outcome,
          );
      const { decided } = picked;
      let { after } = picked;
      if (decided.kind === "take" && text !== undefined) {
        after = decideNode(simulated, node, {
          ...decided,
          outputs: { text },
        });
      }
      const answer = w.decide.execute(
        new DecideNodeCommand(owner, "r", node, decided),
      );
      expect(answer, `seed ${seed}`).toEqual({ kind: "decided" });
      unclear.delete(node);
      simulated = startDue(after).run;
      done.decided++;
    } else if (by?.kind === "question") {
      const roll = random.int(0, 99);
      if (roll < 10) {
        w.questions.dismiss(by.id);
        dismissed.add(node);
        simulated = holdNode(simulated, node, "owner");
      } else if (roll < 25) {
        w.questions.answer("it depends", by.id);
        unclear.set(node, "it depends");
        simulated = holdNode(simulated, node, "owner");
      } else {
        const outcome = random.pick(found.outcomes);
        w.questions.answer(outcome, by.id);
        const text = { text: "" };
        simulated = startDue(finishNode(simulated, node, outcome, text)).run;
      }
      done.answered++;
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
  const total = { ended: 0, owned: 0, decided: 0, answered: 0 };
  for (let seed = 1; seed <= RUNS; seed++) {
    const { simulated, stored, done } = await drive(seed, mode);
    if (!stored) throw new Error(`seed ${seed}: the run is gone`);
    expect(seen(stored.state), `seed ${seed}`).toEqual(seen(simulated));
    expect(stored.result, `seed ${seed}`).toBe(runResult(simulated));
    if (stored.status === "ended") total.ended++;
    total.owned += done.owned;
    total.decided += done.decided;
    total.answered += done.answered;
  }
  return total;
}

describe("advance-run: random graphs", () => {
  it("ends as the domain's simulation does", async () => {
    const { ended } = await compare({ ownerShare: 0, decides: false });
    // The rest wait for their owner, as the simulation does.
    expect(ended).toBeGreaterThan(RUNS / 4);
  }, 300_000);

  it("does so with steps of the owner and with decisions", async () => {
    const total = await compare({ ownerShare: 0.3, decides: true });
    expect(total.ended).toBe(RUNS);
    expect(total.owned).toBeGreaterThan(RUNS / 4);
    expect(total.decided).toBeGreaterThan(RUNS / 4);
  }, 300_000);

  it("does so with human steps and a random person", async () => {
    const total = await compare({
      ownerShare: 0.2,
      humanShare: 0.4,
      decides: true,
    });
    expect(total.ended).toBe(RUNS);
    expect(total.answered).toBeGreaterThan(RUNS / 4);
  }, 300_000);

  // A person may take days, so only `hours` end a run that nobody answers. Half
  // the runs have that limit and no answer, the other half a late person.
  it("leaves the owner's task held for ever in no state of a run", async () => {
    let asked = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      const random = mulberry32(seed);
      const drawn = withoutItems(randomGraph(random), random, {
        ownerShare: 0.2,
        humanShare: 0.4,
        decides: false,
      });
      const answers = seed % 2 === 0;
      const graph = answers
        ? drawn
        : { ...drawn, limits: { ...drawn.limits, hours: 100 } };
      const w = runWorld();
      w.ownerTasks.put({
        leftUsd: undefined,
        requesters: [random.chance(0.5) ? "lead" : "human"] as never,
      });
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
      // The owner does nothing, and time passes.
      for (let i = 0; i < 40; i++) {
        await w.advance.execute(new AdvanceRunCommand("r"));
        for (const { id, question } of w.questions.open()) {
          if (!answers || !random.chance(0.3)) continue;
          if (random.chance(0.1)) w.questions.dismiss(id);
          else w.questions.answer(question.options[0] ?? "no idea", id);
        }
        for (const [task, state] of w.nodeTasks.states) {
          if (state.state === "working") {
            w.nodeTasks.set(task, { state: "failed", error: "boom" });
          }
        }
        w.clock.pass(24 * 60);
      }
      expect(w.runs.get("r")?.status, `seed ${seed}`).not.toBe("open");
      expect(w.questions.open(), `seed ${seed}`).toEqual([]);
      expect(w.ownerTasks.find("t1")?.state, `seed ${seed}`).toBe("working");
      asked += w.questions.asked.length;
    }
    // Or the above says nothing about questions.
    expect(asked).toBeGreaterThan(RUNS / 4);
  }, 300_000);
});
