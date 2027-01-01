import { describe, expect, it } from "vitest";
import { CountLiveRunsQuery } from "../../../src/features/evals/queries/count-live-runs/count-live-runs.query.ts";
import { CountLiveRunsUseCase } from "../../../src/features/evals/queries/count-live-runs/count-live-runs.use-case.ts";
import { aRun, FakeEvalRuns, FakeProcess } from "./fakes.ts";

describe("CountLiveRunsUseCase", () => {
  it("counts the running runs of this process", () => {
    const evalRuns = new FakeEvalRuns(
      aRun(),
      aRun({ id: "e_2", status: "completed" }),
      aRun({ id: "e_3", pid: 11 }),
      aRun({ id: "e_4", host: "there" }),
    );
    const useCase = new CountLiveRunsUseCase(evalRuns, new FakeProcess());
    expect(useCase.execute(new CountLiveRunsQuery())).toBe(1);
  });

  it("counts none when nothing runs", () => {
    const useCase = new CountLiveRunsUseCase(
      new FakeEvalRuns(),
      new FakeProcess(),
    );
    expect(useCase.execute(new CountLiveRunsQuery())).toBe(0);
  });
});
