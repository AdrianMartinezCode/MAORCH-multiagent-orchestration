// Random graphs with nested runs, driven by the timer: tasks that succeed,
// fail, are canceled or ask, an owner that decides, is silent or revises, and
// cancels from above. A failing seed is repeated with `drive(seed)`.
import { describe, expect, it } from "vitest";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { Attempt } from "../../../src/features/workflows/domain/model/attempt.ts";
import {
  executionsUsed,
  maxExecutionsOf,
} from "../../../src/features/workflows/domain/model/run.ts";
import { runWorld } from "./support/engine-fakes.ts";
import type { World } from "./support/engine-run.ts";
import { mulberry32 } from "./support/random-graphs.ts";
import { type Drawn, longer, randomShape } from "./support/random-nested.ts";
import { content } from "./support/shape-use-cases.ts";

// With 5000 it takes about 3 minutes, and all passed.
const RUNS = 400;
const TICKS = 300;
const FINAL = new Set(["completed", "failed", "canceled", "rejected"]);
const owner = { agent: "builder", task: "t1", project: "p1" };

const runsOf = (w: World) =>
  w.runs.ofOwnerTask("t1").flatMap(({ id }) => w.runs.get(id) ?? []);

async function setUp(seed: number) {
  const random = mulberry32(seed);
  const w = runWorld();
  w.ownerTasks.put({ leftUsd: 50 });
  /** The JSON of each shape, and of each run that was revised. */
  const drawn = new Map<string, Drawn>();
  const define = (name: string, graph: Drawn) => {
    const { id } = w.shape(content({ name, ...graph }));
    drawn.set(id, graph);
    return id;
  };
  const leaves = [0, 1].map((i) =>
    define(`leaf-${i}`, randomShape(random, [])),
  );
  const middles = [0, 1].map((i) =>
    define(`middle-${i}`, randomShape(random, leaves)),
  );
  const top = randomShape(random, [...middles, ...leaves]);
  const list = ["a", "b", "c"].slice(0, random.int(0, 3));
  const budget = random.int(2, 8);
  const answer = await w.start.execute(
    new StartRunCommand(
      owner,
      { kind: "drawn", content: content({ ...top }) },
      { list },
      budget,
    ),
  );
  if (answer.kind !== "started") {
    throw new Error(`seed ${seed}: ${JSON.stringify(answer)}`);
  }
  return { random, w, drawn, top, id: answer.run.id, budget };
}

type Setup = Awaited<ReturnType<typeof setUp>>;

/** What the agents of the running tasks, and people, do. */
function work({ random, w }: Setup, silent: boolean): void {
  for (const run of runsOf(w).filter((r) => r.status === "open")) {
    for (const { by, state, reason } of w.runs.attempts(run.id)) {
      if (state !== "running" || by?.kind !== "task") continue;
      const task = w.nodeTasks.state(by.id);
      if (!task) continue;
      if (task.state === "input-required") {
        // A person answers in time, even when the owner says nothing.
        const person = reason === "waits for a person";
        if ((person || !silent) && random.chance(0.4)) {
          w.nodeTasks.set(by.id, { state: "working" });
        }
        continue;
      }
      if (task.state !== "working" || !random.chance(0.6)) continue;
      // Now and then a task spends a little more than it was given.
      const costUsd =
        Math.floor(
          (task.budgetUsd ?? 0) *
            (random.chance(0.05) ? 1.2 : random.int(0, 10) / 10) *
            100,
        ) / 100;
      const roll = random.int(1, 100);
      if (roll <= 10) {
        w.nodeTasks.set(by.id, { state: "failed", error: "boom", costUsd });
      } else if (roll <= 17) {
        w.nodeTasks.set(by.id, { state: "canceled", costUsd });
      } else if (roll <= 27) {
        const asks = { state: "input-required", question: "Which?" } as const;
        w.nodeTasks.set(by.id, asks);
      } else {
        w.nodeTasks.set(by.id, { costUsd });
        const node = run.state.graph.nodes.find(
          (n) => n.id === w.runs.attemptOfTask(by.id)?.node,
        );
        const outcomes = node && "outcomes" in node ? node.outcomes : ["done"];
        w.finishNode.execute(
          new FinishNodeCommand(
            { agent: task.agent, task: by.id },
            random.pick([...outcomes]),
          ),
        );
        w.nodeTasks.set(by.id, { state: "completed" });
      }
    }
  }
  const [question] = w.questions.open();
  if (question && random.chance(0.3)) {
    if (random.chance(0.15)) w.questions.dismiss(question.id);
    else w.questions.answer("done", question.id);
  }
}

/** The owner does its steps and decides what is held. */
function ownerActs({ random, w }: Setup, total: Totals): void {
  for (const run of runsOf(w).filter((r) => r.status === "open")) {
    for (const attempt of w.runs.attempts(run.id)) {
      const { node, item, state } = attempt;
      const which = item === undefined ? {} : { item: item + 1 };
      const found = run.state.graph.nodes.find((n) => n.id === node);
      const owns =
        state === "running" &&
        found?.kind === "agent" &&
        found.agent === "$owner";
      if (owns && random.chance(0.5)) {
        w.finishNode.execute(
          new FinishNodeCommand(
            owner,
            random.pick([...found.outcomes]),
            {},
            { run: run.id, node, ...which },
          ),
        );
        total.ownerSteps++;
      }
      if (state !== "held" || !random.chance(0.5)) continue;
      const kind = random.pick([
        "again",
        "take",
        "fail",
        "skip",
        "end",
      ] as const);
      const decision =
        kind === "take" ? { kind, on: "done" as const } : { kind };
      const answer = w.decide.execute(
        new DecideNodeCommand(owner, run.id, node, decision, which),
      );
      if (answer.kind === "decided") total.decisions++;
    }
  }
}

/** The owner or the human changes an open run, its graph or its budget. */
async function revise(setup: Setup, total: Totals): Promise<void> {
  const { random, w, drawn, id } = setup;
  const open = runsOf(w).filter((r) => r.status === "open");
  if (open.length === 0) return;
  const run = random.pick([...open]);
  const old = drawn.get(run.id) ?? drawn.get(run.shape.id) ?? setup.top;
  const graph = random.chance(0.4)
    ? longer(old, `x${total.revisions}`)
    : undefined;
  const had = run.budgetUsd ?? 1;
  const budgetUsd = graph
    ? undefined
    : Math.min(9, Math.round(had * (1 + random.int(0, 10) / 10) * 100) / 100);
  const answer = await w.revise.execute(
    new ReviseRunCommand(random.chance(0.5) ? "human" : owner, run.id, {
      reason: "more",
      ...(graph && {
        graph: { start: graph.start, nodes: graph.nodes, edges: graph.edges },
      }),
      ...(budgetUsd !== undefined && { budgetUsd }),
    }),
  );
  if (answer.kind !== "revised") return;
  total.revisions++;
  if (graph) drawn.set(run.id, graph);
  else if (run.id === id) total.raises++;
}

type Totals = {
  ticks: number;
  runs: number;
  items: number;
  tasks: number;
  ownerSteps: number;
  decisions: number;
  revisions: number;
  raises: number;
  cancels: number;
  asked: number;
  results: Record<string, number>;
};

/** What must hold after every tick; `budget` is the most the run ever had. */
function check({ w, id }: Setup, budget: number, why: string): void {
  const runs = runsOf(w);
  const attempts: Attempt[] = runs.flatMap((r) => w.runs.attempts(r.id));
  const keys = attempts.map((a) =>
    [a.runId, a.node, a.execution, a.item, a.try].join(" "),
  );
  expect(new Set(keys).size, `${why}: a step twice`).toBe(keys.length);

  const byId = new Map(runs.map((r) => [r.id, r]));
  const overAbove = (runId: string): boolean => {
    const run = byId.get(runId);
    if (!run) return false;
    return (
      run.status !== "open" ||
      (run.parent !== undefined && overAbove(run.parent.runId))
    );
  };
  for (const run of runs.filter((r) => overAbove(r.id))) {
    expect(run.status, `${why}: ${run.id} open below`).not.toBe("open");
    for (const { by } of w.runs.attempts(run.id)) {
      if (by?.kind === "task") {
        const state = w.nodeTasks.state(by.id)?.state ?? "";
        expect(FINAL.has(state), `${why}: ${by.id} is ${state}`).toBe(true);
      }
      if (by?.kind === "question") {
        const open = w.questions.open().map((q) => q.id);
        expect(open, `${why}: question below`).not.toContain(by.id);
      }
    }
  }

  const top = byId.get(id);
  if (!top) throw new Error(`${why}: no run`);
  const executions = runs.reduce((n, r) => n + executionsUsed(r.state), 0);
  expect(executions, `${why}: executions`).toBeLessThanOrEqual(
    maxExecutionsOf(top.state.graph),
  );

  const ownerSteps = runs
    .filter((r) => r.status === "open")
    .flatMap((r) =>
      w.runs.attempts(r.id).filter((a) => {
        const node = r.state.graph.nodes.find((n) => n.id === a.node);
        return (
          a.state === "running" &&
          node?.kind === "agent" &&
          node.agent === "$owner"
        );
      }),
    );
  expect(ownerSteps.length, `${why}: owner steps`).toBeLessThanOrEqual(1);
  expect(w.questions.open().length, `${why}: questions`).toBeLessThanOrEqual(1);

  let spent = 0;
  let over = 0;
  for (const task of w.nodeTasks.states.values()) {
    const { costUsd, budgetUsd = 0, state } = task;
    spent += FINAL.has(state) ? costUsd : Math.max(budgetUsd, costUsd);
    over += Math.max(0, costUsd - budgetUsd);
  }
  expect(spent, `${why}: money`).toBeLessThanOrEqual(budget + over + 1e-6);
}

async function drive(seed: number, total: Totals): Promise<void> {
  const setup = await setUp(seed);
  const { random, w, id } = setup;
  const mode = random.pick(["decides", "silent", "revises"] as const);
  const cancels = random.chance(0.25);
  let budget = setup.budget;
  for (let tick = 0; w.runs.get(id)?.status === "open"; tick++) {
    const why = `seed ${seed}, tick ${tick}`;
    expect(tick, `${why}: does not end`).toBeLessThan(TICKS);
    await w.advanceOpen.execute();
    expect(w.logged, why).toEqual([]);
    check(setup, budget, why);
    total.ticks++;
    work(setup, mode === "silent");
    if (mode !== "silent") ownerActs(setup, total);
    if (mode === "revises" && random.chance(0.15)) {
      await revise(setup, total);
      budget = Math.max(budget, w.runs.get(id)?.budgetUsd ?? 0);
    }
    const open = runsOf(w).filter((r) => r.status === "open");
    if (cancels && open.length > 0 && random.chance(0.03)) {
      const { id: at } = random.pick([...open]);
      w.cancel.execute(new CancelRunCommand(at, "human"));
      total.cancels++;
    }
    w.clock.pass(1);
  }
  await w.advanceOpen.execute();
  check(setup, budget, `seed ${seed}, at the end`);

  const runs = runsOf(w);
  const attempts = runs.flatMap((r) => w.runs.attempts(r.id));
  const tasks = new Set(
    attempts.flatMap((a) => (a.by?.kind === "task" ? [a.by.id] : [])),
  );
  expect(w.nodeTasks.created.length, `seed ${seed}: a task twice`).toBe(
    tasks.size,
  );
  total.runs += runs.length;
  total.items += attempts.filter((a) => a.item !== undefined).length;
  total.tasks += tasks.size;
  total.asked += w.questions.asked.length;
  const top = w.runs.get(id);
  const result = top?.result ?? top?.status ?? "";
  total.results[result] = (total.results[result] ?? 0) + 1;
}

describe("advance-run: random graphs with nested runs", () => {
  it("ends, and holds its rules after every tick", async () => {
    const total: Totals = {
      ticks: 0,
      runs: 0,
      items: 0,
      tasks: 0,
      ownerSteps: 0,
      decisions: 0,
      revisions: 0,
      raises: 0,
      cancels: 0,
      asked: 0,
      results: {},
    };
    for (let seed = 1; seed <= RUNS; seed++) await drive(seed, total);
    // Or the above says little about nesting and what happens to it.
    expect(total.runs).toBeGreaterThan(RUNS * 2);
    expect(total.items).toBeGreaterThan(RUNS / 2);
    expect(total.revisions).toBeGreaterThan(RUNS / 10);
    expect(total.cancels).toBeGreaterThan(RUNS / 50);
  }, 90_000);
});
