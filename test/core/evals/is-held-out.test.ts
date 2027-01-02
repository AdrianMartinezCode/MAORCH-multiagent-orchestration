import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../src/core/task/ports/in/find-task-chain.port.ts";
import { IsHeldOutQuery } from "../../../src/features/evals/queries/is-held-out/is-held-out.query.ts";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { aRun, FakeEvalRuns, FakeUseCase } from "./fakes.ts";

function isHeldOut(...chain: Task[]): boolean {
  const findChain = new FakeUseCase<
    Parameters<FindTaskChainPort["execute"]>[0],
    ReturnType<FindTaskChainPort["execute"]>
  >(() => chain);
  const evalRuns = new FakeEvalRuns(
    aRun({ id: "e_held", suite: "holdout" }),
    aRun({ id: "e_open", suite: "regression" }),
  );
  return new IsHeldOutUseCase(findChain, evalRuns).execute(
    new IsHeldOutQuery("t_1"),
  );
}

describe("IsHeldOutUseCase", () => {
  it("is true for a task of a holdout run", () => {
    expect(isHeldOut(aTask({ requestedBy: "evals:e_held" }))).toBe(true);
  });

  it("is true for a task under a task of a holdout run", () => {
    const above = aTask({ id: "t_0", requestedBy: "evals:e_held" });
    expect(isHeldOut(aTask({ requestedBy: "lead" }), above)).toBe(true);
  });

  it("is false for a task of a regression run", () => {
    expect(isHeldOut(aTask({ requestedBy: "evals:e_open" }))).toBe(false);
  });

  it("is false for a task of an unknown run", () => {
    expect(isHeldOut(aTask({ requestedBy: "evals:e_none" }))).toBe(false);
  });

  it("is false for a task whose caller is not an eval run", () => {
    expect(isHeldOut(aTask({ requestedBy: "lead" }))).toBe(false);
  });

  it("is false for an unknown task", () => {
    expect(isHeldOut()).toBe(false);
  });
});
