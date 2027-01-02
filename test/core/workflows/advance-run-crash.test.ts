import { describe, expect, it } from "vitest";
import { AdvanceRunUseCase } from "../../../src/features/workflows/commands/advance-run/advance-run.use-case.ts";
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
  ["ownerThreads", ["send"]],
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
      const restore = [w.runs, w.nodeTasks, w.ownerThreads].map(snapshot);
      try {
        return work();
      } catch (error) {
        for (const back of restore) back();
        throw error;
      }
    },
  };
  const build = () => {
    w.advance = new AdvanceRunUseCase(
      w.runs,
      w.shapes,
      w.ownerTasks,
      w.nodeTasks,
      w.ownerThreads,
      unitOfWork,
      w.clock,
    );
    w.finishNode = new FinishNodeUseCase(w.runs, w.nodeTasks, unitOfWork);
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

describe("advance-run: crashes and calls at once", () => {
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
