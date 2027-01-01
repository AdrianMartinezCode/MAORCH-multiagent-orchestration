import { describe, expect, it } from "vitest";
import { CancelTaskCommand } from "../../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { CancelTaskPort } from "../../../src/core/task/ports/in/cancel-task.port.ts";
import type { WaitForTaskPort } from "../../../src/core/task/ports/in/wait-for-task.port.ts";
import { AwaitEvalTaskCommand } from "../../../src/features/evals/commands/await-eval-task/await-eval-task.command.ts";
import { AwaitEvalTaskUseCase } from "../../../src/features/evals/commands/await-eval-task/await-eval-task.use-case.ts";
import { EvalRunRefusedError } from "../../../src/features/evals/domain/errors/eval-run-refused.error.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeUseCase } from "./fakes.ts";

/** The task is `working` until the clock reaches `doneAt`. */
function setup(doneAt: number) {
  const clock = new FakeClock();
  const done: Partial<Task> = {
    state: "completed",
    result: "ok",
    costUsd: 0.2,
  };
  const wait = new FakeUseCase<
    Parameters<WaitForTaskPort["execute"]>[0],
    ReturnType<WaitForTaskPort["execute"]>
  >(async (q) => {
    await clock.sleep(q.waitSeconds * 1000);
    return aTask(clock.now() >= doneAt ? done : {});
  });
  const cancel = new FakeUseCase<
    Parameters<CancelTaskPort["execute"]>[0],
    ReturnType<CancelTaskPort["execute"]>
  >(async () => aTask({ state: "canceled" }));
  const useCase = new AwaitEvalTaskUseCase(wait, cancel, clock);
  const run = (timeoutMs: number) =>
    useCase.execute(new AwaitEvalTaskCommand("t_1", "evals:e_1", timeoutMs));
  return { run, wait, cancel };
}

describe("AwaitEvalTaskUseCase", () => {
  it("waits in slices of at most 20 s until the task is final", async () => {
    const s = setup(45_000);
    await expect(s.run(120_000)).resolves.toEqual({
      state: "completed",
      result: "ok",
      costUsd: 0.2,
      agent: "worker",
      thread: "task:t_1",
    });
    expect(s.wait.asked.map((q) => q.waitSeconds)).toEqual([20, 20, 20]);
    expect(s.cancel.asked).toEqual([]);
  });

  it("cancels a task that is not final when the timeout is over", async () => {
    const s = setup(Number.POSITIVE_INFINITY);
    await expect(s.run(30_000)).resolves.toMatchObject({ state: "working" });
    expect(s.wait.asked.map((q) => q.waitSeconds)).toEqual([20, 10]);
    expect(s.cancel.asked).toEqual([new CancelTaskCommand("evals:e_1", "t_1")]);
  });

  it("swallows a domain error from the cancel", async () => {
    const s = setup(Number.POSITIVE_INFINITY);
    s.cancel.answer = async () => {
      throw new EvalRunRefusedError("already final");
    };
    await expect(s.run(20_000)).resolves.toMatchObject({ state: "working" });
    expect(s.cancel.asked).toHaveLength(1);
  });
});
