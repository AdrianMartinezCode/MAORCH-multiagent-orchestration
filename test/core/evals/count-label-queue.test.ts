import { describe, expect, it } from "vitest";
import { CountLabelQueueQuery } from "../../../src/features/evals/queries/count-label-queue/count-label-queue.query.ts";
import { CountLabelQueueUseCase } from "../../../src/features/evals/queries/count-label-queue/count-label-queue.use-case.ts";
import { aJudged, aLabel, FakeJudged, FakeLabels } from "./label-fakes.ts";

describe("CountLabelQueueUseCase", () => {
  it("counts every item without a human label, past the list's limit", () => {
    const judged = Array.from({ length: 60 }, (_, i) =>
      aJudged({ taskId: `t_${i}` }),
    );
    const useCase = new CountLabelQueueUseCase(
      new FakeLabels([aLabel({ taskId: "t_0" })]),
      new FakeJudged(judged),
    );
    expect(useCase.execute(new CountLabelQueueQuery())).toBe(59);
  });
});
