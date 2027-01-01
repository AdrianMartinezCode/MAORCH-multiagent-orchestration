import { describe, expect, it } from "vitest";
import type { ListPluginsPort } from "../../../src/core/plugin/ports/in/list-plugins.port.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import { StartEvalRunCommand } from "../../../src/features/evals/commands/start-eval-run/start-eval-run.command.ts";
import { StartEvalRunUseCase } from "../../../src/features/evals/commands/start-eval-run/start-eval-run.use-case.ts";
import { EvalRunRefusedError } from "../../../src/features/evals/domain/errors/eval-run-refused.error.ts";
import type { EvalCase } from "../../../src/features/evals/domain/model/case.ts";
import type { RunTrialPort } from "../../../src/features/evals/ports/in/run-trial.port.ts";
import type { TellRunEndPort } from "../../../src/features/evals/ports/in/tell-run-end.port.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import {
  aCase,
  FakeEvalRuns,
  FakeProcess,
  FakeUseCase,
  ShortIds,
} from "./fakes.ts";

/** Puts the fake's runs and waits back as they were when `work` throws. */
class RollbackUnitOfWork implements UnitOfWork {
  constructor(private readonly evalRuns: FakeEvalRuns) {}

  run<T>(work: () => T): T {
    const { runs, waiting } = this.evalRuns;
    const keptRuns = [...runs];
    const keptWaiting = [...waiting];
    try {
      return work();
    } catch (err) {
      runs.clear();
      for (const [id, run] of keptRuns) runs.set(id, run);
      waiting.clear();
      for (const [id, wait] of keptWaiting) waiting.set(id, wait);
      throw err;
    }
  }
}

function setup(cases: EvalCase[] = [aCase()]) {
  const evalRuns = new FakeEvalRuns();
  const registry = new EvalRunRegistry();
  const runTrial = new FakeUseCase<
    Parameters<RunTrialPort["execute"]>[0],
    ReturnType<RunTrialPort["execute"]>
  >(async () => ({ verdict: "pass", costUsd: 0.5 }));
  const tell = new FakeUseCase<Parameters<TellRunEndPort["execute"]>[0], void>(
    () => {},
  );
  const listPlugins = new FakeUseCase<
    Parameters<ListPluginsPort["execute"]>[0],
    ReturnType<ListPluginsPort["execute"]>
  >(() => ({ plugins: [], errors: [] }));
  const useCase = new StartEvalRunUseCase(
    evalRuns,
    {
      version: () => ({ sha: "head", tree: "tree", dirty: true }),
      casesAt: () => ({ cases, sha: "refsha", tree: "reftree" }),
    },
    { all: () => cases },
    listPlugins,
    new FakeProcess(),
    registry,
    runTrial,
    tell,
    new FakeClock(),
    new ShortIds(),
    new RollbackUnitOfWork(evalRuns),
  );
  return { useCase, evalRuns, registry, runTrial, tell };
}

describe("StartEvalRunUseCase", () => {
  it("writes the row and the wait and holds the run before it returns", async () => {
    const { useCase, evalRuns, registry } = setup();
    const { runId, done } = useCase.execute(
      new StartEvalRunCommand(
        "worker",
        "lead",
        undefined,
        undefined,
        undefined,
        undefined,
        "task:t_9",
      ),
    );
    expect(runId).toBe("e_1");
    expect(evalRuns.get(runId)).toMatchObject({
      status: "running",
      suite: "regression",
      gitSha: "head",
      dirty: true,
      createdBy: "lead",
      pid: 10,
      host: "here",
    });
    expect(evalRuns.waits()).toEqual([
      { runId, thread: "task:t_9", agent: "lead" },
    ]);
    expect(registry.get(runId)).not.toBeNull();
    await done;
  });

  it("a wait that cannot be stored leaves no run row, no live run, and the error reaches the caller", () => {
    const { useCase, evalRuns, registry, runTrial } = setup();
    const failure = new Error("wait not stored");
    evalRuns.addWait = () => {
      throw failure;
    };
    const command = new StartEvalRunCommand(
      "worker",
      "lead",
      undefined,
      undefined,
      undefined,
      undefined,
      "task:t_9",
    );
    expect(() => useCase.execute(command)).toThrow(failure);
    expect(evalRuns.runs.size).toBe(0);
    expect(registry.get("e_1")).toBeNull();
    expect(runTrial.asked).toEqual([]);
  });

  it("runs the trials, finishes the run and tells the starter", async () => {
    const { useCase, evalRuns, registry, runTrial, tell } = setup();
    const { runId, done } = useCase.execute(
      new StartEvalRunCommand(
        "worker",
        "lead",
        "regression",
        2,
        5,
        undefined,
        "task:t_9",
      ),
    );
    await expect(done).resolves.toMatchObject({
      status: "completed",
      costUsd: 1,
    });
    expect(runTrial.asked.map((c) => c.trial)).toEqual([1, 2]);
    expect(evalRuns.get(runId)).toMatchObject({
      status: "completed",
      costUsd: 1,
    });
    expect(registry.get(runId)).toBeNull();
    expect(tell.asked).toHaveLength(1);
    expect(tell.asked[0]?.message).toContain(
      `Eval run ${runId} of worker (regression) completed.`,
    );
  });

  it("skips the trials left once the budget is spent, and tells nobody without a thread", async () => {
    const { useCase, evalRuns, tell } = setup();
    const { done } = useCase.execute(
      new StartEvalRunCommand("worker", "lead", "regression", 2, 0.5),
    );
    await expect(done).resolves.toMatchObject({ status: "stopped" });
    expect(evalRuns.rows).toMatchObject([
      { trial: 2, grader: "runner:skipped", verdict: "unknown" },
    ]);
    expect(tell.asked).toEqual([]);
    expect(evalRuns.waits()).toEqual([]);
  });

  it("ends with error and keeps what was spent when a trial throws", async () => {
    const { useCase, evalRuns, runTrial } = setup();
    runTrial.answer = async (c) => {
      if (c.trial === 2) throw new Error("boom");
      return { verdict: "pass", costUsd: 0.5 };
    };
    const { runId, done } = useCase.execute(
      new StartEvalRunCommand("worker", "lead", "regression", 2),
    );
    await expect(done).resolves.toMatchObject({
      status: "error",
      error: "boom",
      costUsd: 0.5,
    });
    expect(evalRuns.get(runId)).toMatchObject({
      status: "error",
      costUsd: 0.5,
    });
  });

  it("refuses a start that cannot be made, writing no row", () => {
    const { useCase, evalRuns } = setup();
    const refused = (command: StartEvalRunCommand, text: string) => {
      expect(() => useCase.execute(command)).toThrow(EvalRunRefusedError);
      expect(() => useCase.execute(command)).toThrow(text);
    };
    refused(
      new StartEvalRunCommand("worker", "lead", "nope"),
      "suite must be one of regression, capability, holdout, got 'nope'",
    );
    refused(
      new StartEvalRunCommand("other", "lead"),
      "no regression cases for other",
    );
    refused(
      new StartEvalRunCommand(
        "worker",
        "lead",
        "holdout",
        undefined,
        undefined,
        "main",
      ),
      "held-out cases are never read from a ref",
    );
    expect(evalRuns.runs.size).toBe(0);
  });
});
