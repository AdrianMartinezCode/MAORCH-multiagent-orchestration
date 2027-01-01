// `start-eval-run` and `tell-run-end` over a real store, with one case of
// `builder` whose trial the test settles.

import type { SqliteDatabase } from "../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { EventPublisher } from "../../src/core/shared/event.publisher.ts";
import { EvalRunRegistry } from "../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import { StartEvalRunCommand } from "../../src/features/evals/commands/start-eval-run/start-eval-run.command.ts";
import { StartEvalRunUseCase } from "../../src/features/evals/commands/start-eval-run/start-eval-run.use-case.ts";
import { TellRunEndUseCase } from "../../src/features/evals/commands/tell-run-end/tell-run-end.use-case.ts";
import type { TrialOutcome } from "../../src/features/evals/ports/in/run-trial.port.ts";
import { systemClock } from "../clock.ts";
import { aCase } from "../core/evals/fakes.ts";
import { taskPorts } from "./tasks.ts";

export function evalRunStarter(
  store: SqliteDatabase,
  events: EventPublisher,
  {
    trial,
    finishFails = false,
  }: { trial: Promise<TrialOutcome>; finishFails?: boolean },
) {
  const registry = new EvalRunRegistry();
  const ports = taskPorts(store);
  const tellRunEnd = new TellRunEndUseCase(
    store.evalRuns,
    ports.applyTaskChanges,
    ports.sendMessage,
    new SqliteUnitOfWork(store),
    events,
  );
  const evalRuns = {
    create: store.evalRuns.create.bind(store.evalRuns),
    addResult: store.evalRuns.addResult.bind(store.evalRuns),
    addWait: store.evalRuns.addWait.bind(store.evalRuns),
    finish: (...args: Parameters<typeof store.evalRuns.finish>) => {
      if (finishFails) throw new Error("boom");
      store.evalRuns.finish(...args);
    },
  };
  const startEvalRun = new StartEvalRunUseCase(
    evalRuns,
    {
      version: () => ({ sha: "abc", tree: null, dirty: false }),
      casesAt: () => ({ error: "no ref here" }),
    },
    { all: () => [aCase({ target: "builder" })] },
    { execute: () => ({ plugins: [], errors: [] }) },
    {
      pid: process.pid,
      host: "here",
      alive: () => true,
      startedAt: () => null,
    },
    registry,
    { execute: () => trial },
    tellRunEnd,
    systemClock,
    { shortId: () => "1" },
    new SqliteUnitOfWork(store),
  );
  /** Starts run `e_1` of `builder` as `createdBy`, telling `replyThread`. */
  const start = (createdBy: string, replyThread?: string) =>
    startEvalRun.execute(
      new StartEvalRunCommand(
        "builder",
        createdBy,
        undefined,
        undefined,
        undefined,
        undefined,
        replyThread,
      ),
    );
  return { start, registry, tellRunEnd };
}
