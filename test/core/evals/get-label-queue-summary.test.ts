import { describe, expect, it } from "vitest";
import { GetLabelQueueSummaryQuery } from "../../../src/features/evals/queries/get-label-queue-summary/get-label-queue-summary.query.ts";
import { GetLabelQueueSummaryUseCase } from "../../../src/features/evals/queries/get-label-queue-summary/get-label-queue-summary.use-case.ts";
import { IsHeldOutUseCase } from "../../../src/features/evals/queries/is-held-out/is-held-out.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import {
  aHeldOutTask,
  aJudged,
  aLabel,
  FakeChains,
  FakeJudged,
  FakeLabels,
  holdoutRuns,
} from "./label-fakes.ts";

function summary(limit?: number) {
  const useCase = new GetLabelQueueSummaryUseCase(
    new FakeLabels([aLabel({ taskId: "t_done" })]),
    new FakeJudged([
      aJudged({ taskId: "t_done" }),
      aJudged({ taskId: "t_held" }),
      aJudged({ taskId: "t_new", at: "2026-03-02T00:00:00.000Z" }),
      aJudged({ taskId: "t_old", at: "2026-01-01T00:00:00.000Z" }),
    ]),
    { rating: () => null },
    new IsHeldOutUseCase(
      new FakeChains(
        aHeldOutTask("t_held"),
        aTask({ id: "t_new" }),
        aTask({ id: "t_old" }),
      ),
      holdoutRuns(),
    ),
  );
  return useCase.execute(new GetLabelQueueSummaryQuery(limit));
}

describe("GetLabelQueueSummaryUseCase", () => {
  it("counts by rubric and lists the oldest first, without held-out tasks", () => {
    const view = summary();
    expect(view.total).toBe(2);
    expect(view.byRubric).toEqual([
      { rubric: "clarity", count: 2, disagreeing: 0 },
    ]);
    expect(view.oldest.map((i) => i.taskId)).toEqual(["t_old", "t_new"]);
  });

  it("lists only as many as asked, counting all", () => {
    const view = summary(1);
    expect(view.total).toBe(2);
    expect(view.oldest.map((i) => i.taskId)).toEqual(["t_old"]);
  });
});
