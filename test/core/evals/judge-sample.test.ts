import { describe, expect, it } from "vitest";
import type { FindAgentPort } from "../../../src/core/agent/ports/in/find-agent.port.ts";
import { JudgeSampleCommand } from "../../../src/features/evals/commands/judge-sample/judge-sample.command.ts";
import { JudgeSampleUseCase } from "../../../src/features/evals/commands/judge-sample/judge-sample.use-case.ts";
import type { RealJudgeRow } from "../../../src/features/evals/domain/model/eval-result.ts";
import type { SampleCandidate } from "../../../src/features/evals/domain/model/judged-item.ts";
import type { JudgeItemPort } from "../../../src/features/evals/ports/in/judge-item.port.ts";
import { ListSamplePicksUseCase } from "../../../src/features/evals/queries/list-sample-picks/list-sample-picks.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeEvalRuns, FakeRubrics, FakeUseCase, ShortIds } from "./fakes.ts";

const aCandidate = (id: string): SampleCandidate => ({
  id,
  agent: "worker",
  team: null,
  createdAt: "2026-01-09T00:00:00.000Z",
  requestedBy: "boss",
  result: "done",
  rated: true,
});

function setup(candidates: SampleCandidate[], rows: RealJudgeRow[] = []) {
  const evalRuns = new FakeEvalRuns();
  const clock = new FakeClock();
  clock.time = Date.parse("2026-01-10T00:00:00.000Z");
  const judge = new FakeUseCase<
    Parameters<JudgeItemPort["execute"]>[0],
    ReturnType<JudgeItemPort["execute"]>
  >(async (c) => ({
    dim: c.dim,
    grader: "judge:clarity@abc",
    verdict: "pass",
    reason: "clear",
    cached: false,
    costUsd: 0.1,
    created: true,
    judgeModel: "opus",
    resultHash: "h",
  }));
  const findAgent = new FakeUseCase<
    Parameters<FindAgentPort["execute"]>[0],
    ReturnType<FindAgentPort["execute"]>
  >(() => anAgentSpec());
  const picks = new ListSamplePicksUseCase(
    { candidates: () => candidates, realRows: () => rows },
    new FakeRubrics(),
    {
      all: () => [
        {
          // The profile of an agent that names none.
          name: "default",
          description: "d",
          scorecard: [],
          dimensions: [
            {
              name: "clear",
              grader: "judge",
              rubric: "clarity",
              value: "rate",
            },
          ],
          rubrics: ["clarity"],
        },
      ],
    },
    findAgent,
  );
  const useCase = new JudgeSampleUseCase(
    picks,
    evalRuns,
    { realRows: () => [] },
    judge,
    clock,
    new ShortIds(),
    1,
  );
  return { useCase, evalRuns, judge };
}

describe("JudgeSampleUseCase", () => {
  it("judges the picks of the last week and writes a row of no run for each", async () => {
    const s = setup([aCandidate("t_1")]);
    await expect(
      s.useCase.execute(new JudgeSampleCommand()),
    ).resolves.toMatchObject({ judged: 1, created: 1, costUsd: 0.1 });
    expect(s.judge.asked).toMatchObject([
      { taskId: "t_1", rubric: "clarity", requestedBy: "evals:judge" },
    ]);
    expect(s.evalRuns.rows).toMatchObject([
      {
        runId: null,
        caseId: "real",
        trial: 0,
        taskId: "t_1",
        verdict: "pass",
        judgeModel: "opus",
      },
    ]);
  });

  it("stops at the item limit", async () => {
    const s = setup([aCandidate("t_1"), aCandidate("t_2")]);
    const report = await s.useCase.execute(
      new JudgeSampleCommand(undefined, undefined, false, 1),
    );
    expect(report).toMatchObject({ judged: 1, limited: true });
  });

  it("judges only the stale pairs when asked for them", async () => {
    const s = setup(
      [aCandidate("t_1"), aCandidate("t_2")],
      [
        {
          taskId: "t_2",
          dimension: "old",
          grader: "judge:clarity@old",
          verdict: "pass",
          reason: null,
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
    );
    await s.useCase.execute(new JudgeSampleCommand(undefined, undefined, true));
    expect(s.judge.asked).toMatchObject([{ taskId: "t_2", dim: "old" }]);
  });
});
