import { describe, expect, it } from "vitest";
import type { FindAgentPort } from "../../../src/core/agent/ports/in/find-agent.port.ts";
import type { CreateTaskPort } from "../../../src/core/task/ports/in/create-task.port.ts";
import { JudgeItemCommand } from "../../../src/features/evals/commands/judge-item/judge-item.command.ts";
import { JudgeItemUseCase } from "../../../src/features/evals/commands/judge-item/judge-item.use-case.ts";
import { EvalItemRefusedError } from "../../../src/features/evals/domain/errors/eval-item-refused.error.ts";
import type { EvalResult } from "../../../src/features/evals/domain/model/eval-result.ts";
import {
  JUDGE_NO_BUDGET,
  judgeInput,
} from "../../../src/features/evals/domain/model/judge.ts";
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
  const open: {
    task: { id: string; requestedBy: string } | null;
    asked: [string, string][];
  } = { task: null, asked: [] };
  const useCase = new JudgeItemUseCase(
    new FakeRubrics(),
    findAgent,
    { cachedVerdict: () => cache.hit, realRows: () => [] },
    getItem,
    createTask,
    awaitTask,
    {
      openTask: (agent, input) => {
        open.asked.push([agent, input]);
        return open.task;
      },
      endedTask: () => null,
    },
  );
  const run = (rubric = "clarity", leftUsd?: number, startNone?: boolean) =>
    useCase.execute(
      new JudgeItemCommand(
        "t_1",
        "done",
        rubric,
        "dim",
        "evals:e_1",
        leftUsd,
        startNone,
      ),
    );
  return { run, cache, getItem, createTask, awaitTask, open };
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

  it("waits on an open judge task of the same input, under its owner, and makes none", async () => {
    const s = setup();
    s.open.task = { id: "t_open", requestedBy: "evals:judge-weekly" };
    await expect(s.run()).resolves.toMatchObject({
      verdict: "pass",
      reason: "clear",
      created: false,
      costUsd: 0,
    });
    expect(s.open.asked).toEqual([
      [
        "eval-judge",
        judgeInput(
          s.getItem.answer({} as Parameters<typeof s.getItem.answer>[0]),
        ),
      ],
    ]);
    expect(s.awaitTask.asked).toMatchObject([
      { taskId: "t_open", requestedBy: "evals:judge-weekly" },
    ]);
    expect(s.createTask.asked).toEqual([]);
  });

  it("is unknown at no cost when the open judge task it waited on did not complete", async () => {
    const s = setup();
    s.open.task = { id: "t_open", requestedBy: "evals:judge" };
    s.awaitTask.answer = async () => ({
      state: "failed",
      result: null,
      costUsd: 0,
      agent: "eval-judge",
      thread: "task:t_open",
    });
    await expect(s.run()).resolves.toMatchObject({
      verdict: "unknown",
      reason: "judge task t_open failed",
      created: false,
      costUsd: 0,
    });
  });

  it("is unknown without a task when told to start none and none is open", async () => {
    const s = setup();
    await expect(s.run("clarity", 1, true)).resolves.toMatchObject({
      verdict: "unknown",
      reason: JUDGE_NO_BUDGET,
      created: false,
      costUsd: 0,
    });
    expect(JUDGE_NO_BUDGET).toBe("run budget spent");
    expect(s.createTask.asked).toEqual([]);
  });

  it("waits on an open judge task also when told to start none", async () => {
    const s = setup();
    s.open.task = { id: "t_open", requestedBy: "evals:judge" };
    await expect(s.run("clarity", 1, true)).resolves.toMatchObject({
      verdict: "pass",
    });
    expect(s.awaitTask.asked).toMatchObject([{ taskId: "t_open" }]);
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
