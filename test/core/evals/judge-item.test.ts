import { describe, expect, it } from "vitest";
import type { FindAgentPort } from "../../../src/core/agent/ports/in/find-agent.port.ts";
import type { CreateTaskPort } from "../../../src/core/task/ports/in/create-task.port.ts";
import { JudgeItemCommand } from "../../../src/features/evals/commands/judge-item/judge-item.command.ts";
import { JudgeItemUseCase } from "../../../src/features/evals/commands/judge-item/judge-item.use-case.ts";
import { EvalItemRefusedError } from "../../../src/features/evals/domain/errors/eval-item-refused.error.ts";
import type { EvalResult } from "../../../src/features/evals/domain/model/eval-result.ts";
import type { AwaitEvalTaskPort } from "../../../src/features/evals/ports/in/await-eval-task.port.ts";
import type { GetEvalItemPort } from "../../../src/features/evals/ports/in/get-eval-item.port.ts";
import { aTask } from "../fakes/a-task.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { aResult, FakeRubrics, FakeUseCase } from "./fakes.ts";

function setup() {
  const cache: { hit: EvalResult | null } = { hit: null };
  const findAgent = new FakeUseCase<
    Parameters<FindAgentPort["execute"]>[0],
    ReturnType<FindAgentPort["execute"]>
  >(() => anAgentSpec({ id: "eval-judge", model: "opus" }));
  const getItem = new FakeUseCase<
    Parameters<GetEvalItemPort["execute"]>[0],
    ReturnType<GetEvalItemPort["execute"]>
  >(() => ({
    taskId: "t_1",
    agent: "worker",
    input: "do it",
    result: "done",
    trajectory: [],
    rubric: { name: "clarity", sha: "abc", text: "## Pass" },
  }));
  const createTask = new FakeUseCase<
    Parameters<CreateTaskPort["execute"]>[0],
    ReturnType<CreateTaskPort["execute"]>
  >(async () => aTask({ id: "t_j", agent: "eval-judge" }));
  const awaitTask = new FakeUseCase<
    Parameters<AwaitEvalTaskPort["execute"]>[0],
    ReturnType<AwaitEvalTaskPort["execute"]>
  >(async () => ({
    state: "completed",
    result: '{"verdict":"pass","reasoning":"clear"}',
    costUsd: 0.1,
    agent: "eval-judge",
    thread: "task:t_j",
  }));
  const useCase = new JudgeItemUseCase(
    new FakeRubrics(),
    findAgent,
    { cachedVerdict: () => cache.hit },
    getItem,
    createTask,
    awaitTask,
  );
  const run = (rubric = "clarity", leftUsd?: number) =>
    useCase.execute(
      new JudgeItemCommand("t_1", "done", rubric, "dim", "evals:e_1", leftUsd),
    );
  return { run, cache, getItem, createTask, awaitTask };
}

describe("JudgeItemUseCase", () => {
  it("makes one judge task within the budget left and grades its verdict", async () => {
    const s = setup();
    await expect(s.run("clarity", 0.2)).resolves.toMatchObject({
      dim: "dim",
      grader: "judge:clarity@abc",
      verdict: "pass",
      reason: "clear",
      cached: false,
      created: true,
      costUsd: 0.1,
    });
    expect(s.getItem.asked.map((q) => q.ref)).toEqual(["t_1:clarity"]);
    expect(s.createTask.asked).toMatchObject([
      { caller: "evals:e_1", agent: "eval-judge", budgetUsd: 0.2 },
    ]);
  });

  it("copies a cached verdict without a judge task", async () => {
    const s = setup();
    s.cache.hit = aResult({ verdict: "fail", reason: "vague" });
    await expect(s.run()).resolves.toMatchObject({
      verdict: "fail",
      reason: "cached: vague",
      cached: true,
      costUsd: 0,
    });
    expect(s.createTask.asked).toEqual([]);
  });

  it("is unknown without a task for a missing rubric, a spent budget or a refused item", async () => {
    const s = setup();
    await expect(s.run("nope")).resolves.toMatchObject({
      verdict: "unknown",
      reason: "no rubric nope",
    });
    await expect(s.run("clarity", 0)).resolves.toMatchObject({
      reason: "run budget spent",
    });
    s.getItem.answer = () => {
      throw new EvalItemRefusedError("not judged");
    };
    await expect(s.run()).resolves.toMatchObject({
      verdict: "unknown",
      reason: "item: not judged",
    });
    expect(s.createTask.asked).toEqual([]);
  });

  it("is unknown when the judge task cannot be created", async () => {
    const s = setup();
    s.createTask.answer = async () => {
      throw new EvalItemRefusedError("denied");
    };
    await expect(s.run()).resolves.toMatchObject({
      verdict: "unknown",
      reason: "judge task: denied",
      created: false,
    });
  });

  it("charges the whole budget to a judge task that did not complete", async () => {
    const s = setup();
    s.awaitTask.answer = async () => ({
      state: "failed",
      result: null,
      costUsd: 0,
      agent: "eval-judge",
      thread: "task:t_j",
    });
    await expect(s.run()).resolves.toMatchObject({
      verdict: "unknown",
      reason: "judge task t_j failed",
      costUsd: 0.35,
    });
  });
});
