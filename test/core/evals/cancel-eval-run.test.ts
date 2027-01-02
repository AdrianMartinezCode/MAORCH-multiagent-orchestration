import { afterEach, describe, expect, it, vi } from "vitest";
import { CancelTaskCommand } from "../../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import type { CancelTaskPort } from "../../../src/core/task/ports/in/cancel-task.port.ts";
import { CancelEvalRunCommand } from "../../../src/features/evals/commands/cancel-eval-run/cancel-eval-run.command.ts";
import { CancelEvalRunUseCase } from "../../../src/features/evals/commands/cancel-eval-run/cancel-eval-run.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import { EvalRunNotFoundError } from "../../../src/features/evals/domain/errors/eval-run-not-found.error.ts";
import { EvalRunNotRunningError } from "../../../src/features/evals/domain/errors/eval-run-not-running.error.ts";
import { NotYourEvalRunError } from "../../../src/features/evals/domain/errors/not-your-eval-run.error.ts";
import type { EvalRun } from "../../../src/features/evals/domain/model/eval-run.ts";
import { aRun, FakeEvalRuns, FakeUseCase } from "./fakes.ts";

function setup(...runs: EvalRun[]) {
  const registry = new EvalRunRegistry();
  const cancel = new FakeUseCase<
    Parameters<CancelTaskPort["execute"]>[0],
    ReturnType<CancelTaskPort["execute"]>
  >(() => new Promise(() => {}));
  const useCase = new CancelEvalRunUseCase(
    new FakeEvalRuns(...runs),
    registry,
    cancel,
  );
  const run = (caller = "lead") =>
    useCase.execute(new CancelEvalRunCommand("e_1", caller));
  return { run, registry, cancel };
}

describe("CancelEvalRunUseCase", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("marks the run canceled and cancels the task in flight without waiting", () => {
    const s = setup(aRun());
    s.registry.add("e_1");
    s.registry.setTask("e_1", "t_1");
    expect(s.run()).toBeUndefined();
    expect(s.registry.get("e_1")?.canceled).toBe(true);
    expect(s.cancel.asked).toEqual([new CancelTaskCommand("evals:e_1", "t_1")]);
  });

  /** Cancels a run whose trial's cancel rejects with `error`. */
  async function cancelRejecting(error: Error) {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const s = setup(aRun());
    s.registry.add("e_1");
    s.registry.setTask("e_1", "t_1");
    vi.spyOn(s.cancel, "execute").mockRejectedValue(error);
    s.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return logged;
  }

  it("logs a cancel of the task that fails unexpectedly", async () => {
    const error = new Error("database is locked");
    const logged = await cancelRejecting(error);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]).toContain(error);
  });

  it("does not log a cancel of the task that is refused", async () => {
    const logged = await cancelRejecting(new EvalRunNotFoundError("e_1"));
    expect(logged).not.toHaveBeenCalled();
  });

  it("refuses an unknown run", () => {
    const s = setup();
    expect(() => s.run()).toThrow(EvalRunNotFoundError);
    expect(() => s.run()).toThrow("no run e_1");
  });

  it("refuses a caller who did not start the run", () => {
    const s = setup(aRun());
    s.registry.add("e_1");
    expect(() => s.run("other")).toThrow(NotYourEvalRunError);
    expect(() => s.run("other")).toThrow("run e_1 was not started by you");
    expect(s.registry.get("e_1")?.canceled).toBe(false);
  });

  it("refuses a run that is over", () => {
    const s = setup(aRun({ status: "completed" }));
    expect(() => s.run()).toThrow(EvalRunNotRunningError);
    expect(() => s.run()).toThrow("run e_1 is already completed");
  });

  it("refuses a run this process does not work on", () => {
    const s = setup(aRun());
    expect(() => s.run()).toThrow(EvalRunNotRunningError);
    expect(() => s.run()).toThrow("run e_1 is not running on this server");
  });
});
