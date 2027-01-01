import { describe, expect, it } from "vitest";
import { ListEvalRunsQuery } from "../../../src/features/evals/queries/list-eval-runs/list-eval-runs.query.ts";
import { ListEvalRunsUseCase } from "../../../src/features/evals/queries/list-eval-runs/list-eval-runs.use-case.ts";
import { aRun, FakeEvalRuns } from "./fakes.ts";

const useCase = new ListEvalRunsUseCase(
  new FakeEvalRuns(aRun(), aRun({ id: "e_2", target: "other" })),
);

describe("ListEvalRunsUseCase", () => {
  it("lists the runs of every target", () => {
    const runs = useCase.execute(new ListEvalRunsQuery());
    expect(runs.map((r) => r.id)).toEqual(["e_1", "e_2"]);
  });

  it("lists the runs of one target", () => {
    const runs = useCase.execute(new ListEvalRunsQuery("other"));
    expect(runs.map((r) => r.id)).toEqual(["e_2"]);
  });
});
