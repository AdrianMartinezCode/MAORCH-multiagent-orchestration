// A crash at any write of the engine, on the fakes: the transaction rolls back
// and the use cases are built new.
import { CoreRunStepGateway } from "../../../../src/features/workflows/adapters/out/core/core-run-step.gateway.ts";
import { AdvanceRunUseCase } from "../../../../src/features/workflows/commands/advance-run/advance-run.use-case.ts";
import { DecideNodeUseCase } from "../../../../src/features/workflows/commands/decide-node/decide-node.use-case.ts";
import { FinishNodeUseCase } from "../../../../src/features/workflows/commands/finish-node/finish-node.use-case.ts";
import { advance, type World } from "./engine-run.ts";
import { json } from "./shape-use-cases.ts";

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
  ["runs", ["open", "save", "addGraph", "addAttempt", "changeAttempt"]],
  ["nodeTasks", ["create", "cancel", "taint"]],
  // `send` goes through `post`.
  ["ownerThreads", ["post"]],
  ["questions", ["ask", "withdraw"]],
] as const;

/**
 * Makes the `at`-th write from now throw, once, and every transaction that
 * throws roll back. The use cases are built new after the crash.
 */
export function crashAt(w: World, at: number) {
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
  /** Does `work`, and after the crash in it does it again. */
  const again = async (work: () => unknown): Promise<void> => {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof Crash)) throw error;
      build();
      await work();
    }
  };
  return {
    seen,
    again,
    /** Advances, and starts again after the crash. */
    advance: () => again(() => advance(w)),
    /** Does `work`; a crash in it is only followed by a restart. */
    restarting(work: () => void) {
      try {
        work();
      } catch (error) {
        if (!(error instanceof Crash)) throw error;
        build();
      }
    },
  };
}
