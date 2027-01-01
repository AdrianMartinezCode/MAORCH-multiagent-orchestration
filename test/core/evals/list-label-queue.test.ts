import { describe, expect, it } from "vitest";
import { ListLabelQueueQuery } from "../../../src/features/evals/queries/list-label-queue/list-label-queue.query.ts";
import { ListLabelQueueUseCase } from "../../../src/features/evals/queries/list-label-queue/list-label-queue.use-case.ts";
import { aJudged, aLabel, FakeJudged, FakeLabels } from "./label-fakes.ts";

function setup(
  judged: ReturnType<typeof aJudged>[],
  ...labels: ReturnType<typeof aLabel>[]
) {
  const useCase = new ListLabelQueueUseCase(
    new FakeLabels(labels),
    new FakeJudged(judged),
    { rating: (id: string) => (id === "t_bad" ? "bad" : null) },
  );
  return (limit?: number) => useCase.execute(new ListLabelQueueQuery(limit));
}

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => aJudged({ taskId: `t_${i}` }));

describe("ListLabelQueueUseCase", () => {
  it("lists the items without a human label, an agent's label leaving them", () => {
    const list = setup(
      [aJudged(), aJudged({ taskId: "t_2" })],
      aLabel(),
      aLabel({ taskId: "t_2", by: "eval-labeller" }),
    );
    expect(list().map((i) => i.taskId)).toEqual(["t_2"]);
  });

  it("puts disagreements first, then the newest", () => {
    const list = setup([
      aJudged({ taskId: "t_old", at: "2026-01-01T00:00:00.000Z" }),
      aJudged({
        taskId: "t_bad",
        rubric: "overall",
        at: "2026-01-02T00:00:00.000Z",
      }),
      aJudged({ taskId: "t_new", at: "2026-01-03T00:00:00.000Z" }),
    ]);
    expect(list().map((i) => [i.taskId, i.disagrees])).toEqual([
      ["t_bad", true],
      ["t_new", false],
      ["t_old", false],
    ]);
  });

  it("cuts to the limit, 50 by default", () => {
    const list = setup(many(60));
    expect(list()).toHaveLength(50);
    expect(list(3)).toHaveLength(3);
  });
});
