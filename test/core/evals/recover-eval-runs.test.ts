import { describe, expect, it } from "vitest";
import { RecoverEvalRunsCommand } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.command.ts";
import { RecoverEvalRunsUseCase } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import type { EvalRun } from "../../../src/features/evals/domain/model/eval-run.ts";
import type { TellRunStarterPort } from "../../../src/features/evals/ports/in/tell-run-starter.port.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { aRun, FakeEvalRuns, FakeProcess, FakeUseCase } from "./fakes.ts";

function setup(...runs: EvalRun[]) {
  const evalRuns = new FakeEvalRuns(...runs);
  const registry = new EvalRunRegistry();
  const tell = new FakeUseCase<
    Parameters<TellRunStarterPort["execute"]>[0],
    void
  >(() => {});
  const useCase = new RecoverEvalRunsUseCase(
    evalRuns,
    new FakeProcess(),
    registry,
    tell,
    new FakeClock(),
  );
  const recover = () => useCase.execute(new RecoverEvalRunsCommand());
  const wait = (runId: string) =>
    evalRuns.addWait({ runId, thread: "task:t_9", agent: "lead" });
  return { recover, wait, evalRuns, registry, tell };
}

describe("RecoverEvalRunsUseCase", () => {
  it("interrupts the runs of a dead process of this host", () => {
    const s = setup(
      aRun({ id: "dead", pid: 99 }),
      aRun({ id: "alive", pid: 10 }),
      aRun({ id: "elsewhere", pid: 99, host: "there" }),
    );
    s.recover();
    expect(s.evalRuns.interrupted).toEqual(["dead"]);
  });

  it("tells the starter of a lost run, whatever its pid says now", () => {
    const s = setup(aRun());
    s.wait("e_1");
    s.recover();
    expect(s.evalRuns.get("e_1")?.status).toBe("interrupted");
    expect(s.tell.asked).toMatchObject([{ runId: "e_1" }]);
    expect(s.tell.asked[0]?.message).toContain(
      "Eval run e_1 of worker (regression) interrupted. The server stopped while it ran",
    );
  });

  it("leaves a run of the registry alone", () => {
    const s = setup(aRun({ pid: 99 }));
    s.wait("e_1");
    s.registry.add("e_1");
    s.recover();
    expect(s.evalRuns.interrupted).toEqual([]);
    expect(s.tell.asked).toEqual([]);
  });
});
