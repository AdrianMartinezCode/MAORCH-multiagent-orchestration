import { describe, expect, it } from "vitest";
import { CoreRunStepGateway } from "../../../src/features/workflows/adapters/out/core/core-run-step.gateway.ts";
import { AdvanceRunUseCase } from "../../../src/features/workflows/commands/advance-run/advance-run.use-case.ts";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { DecideNodeUseCase } from "../../../src/features/workflows/commands/decide-node/decide-node.use-case.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { FinishNodeUseCase } from "../../../src/features/workflows/commands/finish-node/finish-node.use-case.ts";
import { runWorld } from "./support/engine-fakes.ts";
import {
  advance,
  done,
  edge,
  endStep,
  run,
  startIn,
  step,
  toOwner,
  type World,
} from "./support/engine-run.ts";
import { json } from "./support/shape-use-cases.ts";

const chain = {
  nodes: [step("a"), step("b"), endStep("done")],
  edges: [edge("a", "b"), edge("b", "done")],
};

class Crash extends Error {}

/** What `value` holds now, and how to put it back. */
function snapshot(value: object): () => void {
  const saved = Object.entries(value).map(([key, held]) => {
    const copy =
      held instanceof Map
        ? new Map(held)
        : Array.isArray(held)
          ? [...held]
          : held;
    return [key, copy] as const;
  });
  return () => {
    for (const [key, copy] of saved) {
      const now = (value as Record<string, unknown>)[key];
      if (now instanceof Map) {
        now.clear();
        for (const [k, v] of copy as Map<unknown, unknown>) now.set(k, v);
      } else if (Array.isArray(now)) {
        now.splice(0, now.length, ...(copy as unknown[]));
      }
    }
  };
}

const WRITES = [
  ["runs", ["save", "addAttempt", "changeAttempt"]],
  ["nodeTasks", ["create", "cancel", "taint"]],
  // `send` goes through `post`.
  ["ownerThreads", ["post"]],
  ["questions", ["ask", "withdraw"]],
] as const;

/**
 * Makes the `at`-th write from now throw, once, and every transaction that
 * throws roll back. The use cases are built new after the crash.
 */
function crashAt(w: World, at: number) {
  const seen = { writes: 0, crashed: false };
  for (const [store, names] of WRITES) {
    const target = w[store] as unknown as Record<string, unknown>;
    for (const name of names) {
      const write = (target[name] as (...a: unknown[]) => unknown).bind(target);
      target[name] = (...args: unknown[]) => {
        const result = write(...args);
        if (++seen.writes === at) {
          seen.crashed = true;
          throw new Crash();
        }
        return result;
      };
    }
  }
  const unitOfWork = {
    run: <T>(work: () => T): T => {
      const restore = [
        w.runs,
        w.nodeTasks,
        w.ownerThreads,
        w.ownerTasks,
        w.questions,
      ].map(snapshot);
      const seenBefore = w.questions.asked.map((q) => [q, q.seen] as const);
      try {
        return work();
      } catch (error) {
        for (const back of restore) back();
        for (const [question, seen] of seenBefore) question.seen = seen;
        throw error;
      }
    },
  };
  const build = () => {
    const steps = new CoreRunStepGateway(
      w.runs,
      w.shapes,
      w.ownerTasks,
      w.nodeTasks,
      w.ownerThreads,
      unitOfWork,
      w.clock,
      w.questions,
      w.ids,
    );
    w.advance = new AdvanceRunUseCase(steps, w.runs, w.nodeTasks);
    w.finishNode = new FinishNodeUseCase(steps, w.runs, w.nodeTasks);
    w.decide = new DecideNodeUseCase(steps, w.runs, json);
  };
  build();
  return {
    seen,
    restarting(work: () => void) {
      try {
        work();
      } catch (error) {
        if (!(error instanceof Crash)) throw error;
        build();
      }
    },
    /** Advances, and starts again after the crash. */
    async advance() {
      try {
        await advance(w);
      } catch (error) {
        if (!(error instanceof Crash)) throw error;
        build();
        await advance(w);
      }
    },
  };
}

async function drive(at: number) {
  const w = runWorld();
  await startIn(w, chain);
  const engine = crashAt(w, at);
  for (let i = 0; i < 10 && run(w).status === "open"; i++) {
    await engine.advance();
    for (const [id, task] of w.nodeTasks.states) {
      const attempt = w.runs.attemptOfTask(id);
      if (task.state !== "working" || !attempt) continue;
      // The crash may also be at a write of `finish-node`.
      engine.restarting(() => done(w, attempt.node));
    }
  }
  return {
    crashed: engine.seen.crashed,
    status: run(w).status,
    result: run(w).result,
    ends: run(w).state.ends,
    tasks: [...w.nodeTasks.states.keys()],
    reports: toOwner(w).length,
  };
}

/** A step of the owner, then an agent whose answer the owner has to decide. */
const owned = {
  nodes: [
    step("a", { agent: "$owner" }),
    step("b", { outcomes: ["done", "no"] }),
    endStep("done"),
  ],
  edges: [edge("a", "b"), edge("b", "done"), edge("b", "$owner", "no")],
};

/** The owner does what waits for it; `b` answers `no` until decided. */
async function driveOwned(at: number) {
  const w = runWorld();
  await startIn(w, owned);
  // The owner is at work, so that no reminder depends on where the crash was.
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const engine = crashAt(w, at);
  const id = run(w).id;
  let again = true;
  const owner = { agent: "builder", task: "t1" };
  for (let i = 0; i < 20 && run(w).status === "open"; i++) {
    await engine.advance();
    for (const [task, state] of w.nodeTasks.states) {
      const attempt = w.runs.attemptOfTask(task);
      if (state.state !== "working" || !attempt) continue;
      engine.restarting(() => done(w, attempt.node, "no"));
    }
    for (const attempt of w.runs.attempts(id)) {
      if (attempt.state === "running" && attempt.by?.kind === "message") {
        engine.restarting(() => {
          w.finishNode.execute(new FinishNodeCommand(owner, "done"));
        });
      }
      if (attempt.state !== "held") continue;
      engine.restarting(() => {
        const decision = again
          ? ({ kind: "again" } as const)
          : ({ kind: "take", on: "done" } as const);
        const answer = w.decide.execute(
          new DecideNodeCommand(owner, id, attempt.node, decision),
        );
        expect(answer).toEqual({ kind: "decided" });
        again = false;
      });
    }
  }
  return {
    crashed: engine.seen.crashed,
    status: run(w).status,
    result: run(w).result,
    tasks: [...w.nodeTasks.states.keys()],
    attempts: w.runs.attempts(id).map((a) => `${a.node} ${a.state}`),
    briefs: toOwner(w).filter((m) => m.body.includes("has a step for you"))
      .length,
    messages: toOwner(w).length,
  };
}

/** A question, whose answer `a` takes on to an agent. */
const questioned = {
  nodes: [
    {
      id: "a",
      kind: "human",
      instructions: "Decide",
      outcomes: ["approve", "change"],
    },
    step("b"),
    endStep("done"),
  ],
  edges: [
    edge("a", "b", "approve"),
    edge("a", "b", "change"),
    edge("b", "done"),
  ],
};

async function driveHuman(at: number, requester: string) {
  const w = runWorld();
  w.ownerTasks.put({ requesters: [requester] as never });
  await startIn(w, questioned);
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const engine = crashAt(w, at);
  for (let i = 0; i < 10 && run(w).status === "open"; i++) {
    await engine.advance();
    if (w.questions.open().length > 0) w.questions.answer("approve");
    for (const [id, task] of w.nodeTasks.states) {
      const attempt = w.runs.attemptOfTask(id);
      if (task.state !== "working" || !attempt) continue;
      engine.restarting(() => done(w, attempt.node));
    }
  }
  return {
    crashed: engine.seen.crashed,
    status: run(w).status,
    result: run(w).result,
    asked: w.questions.asked.length,
    tasks: [...w.nodeTasks.states.keys()],
    reports: toOwner(w).length,
  };
}

describe("advance-run: crashes and calls at once", () => {
  it.each(["human", "lead"])(
    "ends the same with a question, asked for %s",
    async (requester) => {
      const whole = {
        status: "ended",
        result: "success",
        asked: 1,
        tasks: ["task-1"],
        reports: 1,
      };
      let at = 1;
      for (; at < 100; at++) {
        const { crashed, ...end } = await driveHuman(at, requester);
        expect(end, `crash at write ${at}`).toEqual(whole);
        if (!crashed) break;
      }
      expect(at).toBeGreaterThan(4);
    },
  );

  it("asks and reads an answer once when two calls run at once", async () => {
    const w = runWorld();
    await startIn(w, questioned);
    w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
    await Promise.all([advance(w), advance(w)]);
    expect(w.questions.asked).toHaveLength(1);
    w.questions.answer("approve");
    await Promise.all([advance(w), advance(w)]);
    expect(w.nodeTasks.states.size).toBe(1);
  });

  it("ends the same with owner steps and decisions", async () => {
    const whole = {
      status: "ended",
      result: "success",
      tasks: ["task-1", "task-2"],
      attempts: ["a ended", "b ended", "b ended"],
      briefs: 1,
      // The brief, two held steps and the report.
      messages: 4,
    };
    let at = 1;
    for (; at < 100; at++) {
      const { crashed, ...end } = await driveOwned(at);
      expect(end, `crash at write ${at}`).toEqual(whole);
      if (!crashed) break;
    }
    expect(at).toBeGreaterThan(6);
  });

  it("sends a step of the owner once when two calls run at once", async () => {
    const w = runWorld();
    await startIn(w, owned);
    w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
    await Promise.all([advance(w), advance(w)]);
    expect(toOwner(w)).toHaveLength(1);
  });

  it("decides a held step once when asked twice", async () => {
    const w = runWorld();
    await startIn(w, {
      nodes: [step("a", { retry: 0 }), endStep("done")],
      edges: [edge("a", "done")],
    });
    await advance(w);
    w.nodeTasks.set("task-1", { state: "failed", error: "boom" });
    await advance(w);
    const decide = () =>
      w.decide.execute(
        new DecideNodeCommand("human", run(w).id, "a", { kind: "again" }),
      ).kind;
    expect([decide(), decide()]).toEqual(["decided", "refused"]);
    await Promise.all([advance(w), advance(w)]);
    expect(w.nodeTasks.states.size).toBe(2);
  });

  it("ends the same after a crash at any write", async () => {
    const whole = {
      status: "ended",
      result: "success",
      ends: ["done"],
      tasks: ["task-1", "task-2"],
      reports: 1,
    };
    let at = 1;
    for (; at < 100; at++) {
      const { crashed, ...end } = await drive(at);
      expect(end, `crash at write ${at}`).toEqual(whole);
      if (!crashed) break;
    }
    expect(at).toBeGreaterThan(4);
  });

  const listed = {
    nodes: [
      step("a", { outputs: [{ name: "parts", type: "list" }] }),
      step("b", {
        for_each: { over: { node: "a", output: "parts" }, at_once: 2 },
      }),
      endStep("done"),
    ],
    edges: [edge("a", "b"), edge("b", "done")],
  };

  /** Ends the step of every task that works, by its task. */
  function finishAll(w: World, restarting: (work: () => void) => void) {
    for (const [task, state] of w.nodeTasks.states) {
      const attempt = w.runs.attemptOfTask(task);
      if (state.state !== "working" || !attempt) continue;
      const outputs: Record<string, string[]> =
        attempt.node === "a" ? { parts: ["x", "y", "z"] } : {};
      restarting(() => {
        const by = { agent: state.agent, task };
        w.finishNode.execute(new FinishNodeCommand(by, "done", outputs));
        w.nodeTasks.set(task, { state: "completed" });
      });
    }
  }

  it("ends a list the same after a crash at any write", async () => {
    let at = 1;
    for (; at < 100; at++) {
      const w = runWorld();
      await startIn(w, listed);
      const engine = crashAt(w, at);
      for (let i = 0; i < 10 && run(w).status === "open"; i++) {
        await engine.advance();
        finishAll(w, (work) => engine.restarting(work));
      }
      expect(
        {
          status: run(w).status,
          result: run(w).result,
          tasks: w.nodeTasks.states.size,
          reports: toOwner(w).length,
        },
        `crash at write ${at}`,
      ).toEqual({
        status: "ended",
        result: "success",
        tasks: 4,
        reports: 1,
      });
      if (!engine.seen.crashed) break;
    }
    expect(at).toBeGreaterThan(8);
  });

  it("creates each item's task once when two calls run at once", async () => {
    const w = runWorld();
    await startIn(w, listed);
    const now = (work: () => void) => work();
    for (const tasks of [1, 3, 4]) {
      await Promise.all([advance(w), advance(w)]);
      await Promise.all([advance(w), advance(w)]);
      expect(w.nodeTasks.states.size).toBe(tasks);
      finishAll(w, now);
    }
    await advance(w);
    expect(run(w).status).toBe("ended");
  });

  it("creates each task once when two calls run at once", async () => {
    const w = runWorld();
    await startIn(w, {
      nodes: [step("a"), step("b"), step("c"), endStep("done")],
      edges: [
        edge("a", "b"),
        edge("a", "c"),
        edge("b", "done"),
        edge("c", "done"),
      ],
    });
    await Promise.all([advance(w), advance(w)]);
    expect(w.nodeTasks.states.size).toBe(1);
    done(w, "a");
    await Promise.all([advance(w), advance(w)]);
    expect(w.nodeTasks.states.size).toBe(3);
  });
});
