// A run with a nested run: a crash after any single write changes nothing of
// where it ends, and a call beside an advance leaves what one of the two orders
// would.
import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import type { RunRevision } from "../../../src/features/workflows/domain/model/run-request.ts";
import { crashAt } from "./support/crash.ts";
import {
  edge,
  endStep,
  step,
  toOwner,
  type World,
} from "./support/engine-run.ts";
import {
  childrenOf,
  finish,
  nestedWorld,
  runs,
  sub,
  taskIn,
  tick,
} from "./support/nested.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };

/** `a`, then a question; `a` may also say `no`, which the owner decides. */
const inner = {
  start: "a",
  nodes: [
    step("a", { outcomes: ["done", "no"] }),
    { id: "h", kind: "human", instructions: "Right?", outcomes: ["done"] },
    endStep("done"),
  ],
  edges: [edge("a", "h"), edge("a", "$owner", "no"), edge("h", "done")],
};

/** The nested run `n`, then a task `b`, then the owner's step `o`. */
const above = {
  start: "n",
  nodes: [
    sub("n", "SHAPE"),
    step("b"),
    step("o", { agent: "$owner" }),
    endStep("done"),
  ],
  edges: [edge("n", "b"), edge("b", "o"), edge("o", "done")],
};

const world = () => nestedWorld(inner, {}, above);

/** What is stored of the runs, the tasks and the questions, without ids. */
const stored = (w: World) => ({
  runs: runs(w).map((r) => ({
    nested: r.parent?.node,
    status: r.status,
    result: r.result,
    budget: r.budgetUsd,
    revision: r.state.revision,
    // An advance is two transactions. A call between them may end an attempt
    // that was due and never handed out, which no whole order leaves behind.
    attempts: w.runs
      .attempts(r.id)
      .filter((a) => a.by || a.state !== "ended")
      .map(
        (a) =>
          `${a.node} ${a.execution}.${a.try} ${a.state} ${a.outcome ?? ""}`,
      ),
  })),
  tasks: [...w.nodeTasks.states.values()].map((t) => `${t.agent} ${t.state}`),
  questions: w.questions.asked.map((q) => q.seen.status),
  messages: toOwner(w).length,
});

/** The run to its end, with a crash after the `at`-th write. */
async function drive(at: number) {
  const { w, top } = await world();
  const engine = crashAt(w, at);
  let said = "no";
  for (let i = 0; i < 25 && w.runs.get(top)?.status === "open"; i++) {
    await engine.again(() => tick(w));
    for (const [task, seen] of w.nodeTasks.states) {
      const attempt = w.runs.attemptOfTask(task);
      if (seen.state !== "working" || !attempt) continue;
      engine.restarting(() => {
        finish(w, attempt.runId, attempt.node, said);
        said = "done";
      });
    }
    if (w.questions.open().length > 0) w.questions.answer("done");
    for (const { id } of runs(w).filter((r) => r.status === "open")) {
      for (const { node, state, by } of w.runs.attempts(id)) {
        if (state === "held") {
          engine.restarting(() => {
            w.decide.execute(
              new DecideNodeCommand(owner, id, node, {
                kind: "take",
                on: "done",
              }),
            );
          });
        } else if (state === "running" && by?.kind === "message") {
          engine.restarting(() => {
            w.finishNode.execute(new FinishNodeCommand(owner, "done"));
          });
        }
      }
    }
  }
  return { writes: engine.seen, end: stored(w) };
}

type Made = Awaited<ReturnType<typeof world>> & { child: string };

/** The places of the run where a call may come beside an advance. */
const STAGES = {
  "before the nested run": async () => {},
  "the nested step runs": async ({ w }: Made) => {
    await tick(w, 2);
  },
  "its result is not collected": async ({ w, top }: Made) => {
    await tick(w, 2);
    finish(w, childrenOf(w, top)[0]?.id ?? "", "a");
  },
  "its no is not collected": async ({ w, top }: Made) => {
    await tick(w, 2);
    finish(w, childrenOf(w, top)[0]?.id ?? "", "a", "no");
  },
  "its step is held": async ({ w, top }: Made) => {
    await tick(w, 2);
    finish(w, childrenOf(w, top)[0]?.id ?? "", "a", "no");
    await tick(w, 2);
  },
  "the answer is not collected": async ({ w, top }: Made) => {
    await tick(w, 2);
    finish(w, childrenOf(w, top)[0]?.id ?? "", "a");
    await tick(w, 2);
    w.questions.answer("done");
  },
  "its task failed": async ({ w, top }: Made) => {
    await tick(w, 2);
    const child = childrenOf(w, top)[0]?.id ?? "";
    w.nodeTasks.set(taskIn(w, child), { state: "failed", error: "boom" });
  },
};

const advance = (w: World, id: string) =>
  w.advance.execute(new AdvanceRunCommand(id, false));

const revise = (w: World, id: string, change: Partial<RunRevision>) =>
  w.revise.execute(
    new ReviseRunCommand(owner, id, { reason: "more", ...change }),
  );

const longer = {
  start: "a",
  nodes: [...inner.nodes, step("z")],
  edges: [
    edge("a", "h"),
    edge("a", "$owner", "no"),
    edge("h", "z"),
    edge("z", "done"),
  ],
};

/** What may come beside an advance; each answers with its kind. */
const CALLS: Record<string, (made: Made) => unknown> = {
  "an advance of the run": ({ w, top }) => advance(w, top),
  "an advance of the nested run": ({ w, child }) => advance(w, child),
  "a cancel of the run": ({ w, top }) =>
    w.cancel.execute(new CancelRunCommand(top, "human")),
  "a cancel of the nested run": ({ w, child }) =>
    w.cancel.execute(new CancelRunCommand(child, "human")),
  "a decision": ({ w, child }) =>
    w.decide.execute(
      new DecideNodeCommand(owner, child, "a", { kind: "take", on: "done" }),
    ).kind,
  "a revision of the nested run": async ({ w, child }) =>
    (await revise(w, child, { graph: longer })).kind,
  "a budget for the run": async ({ w, top }) =>
    (await revise(w, top, { budgetUsd: 4.8 })).kind,
};

type Order = (
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
) => Promise<unknown>;

const oneByOne: Order = async (first, second) => {
  await first();
  await second();
};
const atOnce: Order = (first, second) => Promise.all([first(), second()]);

describe("a run with a nested run", () => {
  it("ends the same after a crash at any write", async () => {
    const whole = await drive(Number.POSITIVE_INFINITY);
    expect(whole.end.runs.map((r) => r.result)).toEqual(["success", "success"]);
    expect(whole.end.tasks).toHaveLength(2);
    expect(whole.end.questions).toEqual(["answered"]);
    let at = 1;
    for (; at <= whole.writes.writes; at++) {
      const { writes, end } = await drive(at);
      expect(writes.crashed, `write ${at}`).toBe(true);
      expect(end, `crash at write ${at}`).toEqual(whole.end);
    }
    expect(at).toBeGreaterThan(20);
  }, 300_000);

  it.each(Object.keys(STAGES) as (keyof typeof STAGES)[])(
    "takes a call beside an advance as one after the other: %s",
    async (stage) => {
      let pairs = 0;
      for (const [name, call] of Object.entries(CALLS)) {
        for (const advanced of ["top", "child"] as const) {
          const run = async (order: Order, callFirst: boolean) => {
            const found = await world();
            const made = { ...found, child: "" };
            await STAGES[stage](made);
            made.child = childrenOf(made.w, made.top)[0]?.id ?? "";
            if (
              !made.child &&
              (advanced === "child" || /nested|deci/.test(name))
            ) {
              return;
            }
            let answer: unknown;
            const ticks = () => advance(made.w, made[advanced]);
            const calls = async () => {
              answer = await call(made);
            };
            if (callFirst) await order(calls, ticks);
            else await order(ticks, calls);
            await tick(made.w, 3);
            return { answer, ...stored(made.w) };
          };
          const before = await run(oneByOne, false);
          if (!before) continue;
          const after = await run(oneByOne, true);
          for (const callFirst of [false, true]) {
            const both = await run(atOnce, callFirst);
            expect(
              [JSON.stringify(before), JSON.stringify(after)],
              `${name}, advance of the ${advanced} run, call first: ${callFirst}`,
            ).toContain(JSON.stringify(both));
          }
          pairs++;
        }
      }
      expect(pairs).toBeGreaterThan(2);
    },
    300_000,
  );
});
