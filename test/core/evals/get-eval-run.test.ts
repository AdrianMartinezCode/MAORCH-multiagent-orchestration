import { describe, expect, it } from "vitest";
import type { EvalRun } from "../../../src/features/evals/domain/model/eval-run.ts";
import { GetEvalRunQuery } from "../../../src/features/evals/queries/get-eval-run/get-eval-run.query.ts";
import { GetEvalRunUseCase } from "../../../src/features/evals/queries/get-eval-run/get-eval-run.use-case.ts";
import { aResult, aRun, FakeEvalRuns } from "./fakes.ts";

function setup(run: EvalRun) {
  const evalRuns = new FakeEvalRuns(run);
  evalRuns.addResult(aResult());
  return new GetEvalRunUseCase(
    evalRuns,
    { list: () => [] },
    { items: () => [] },
  );
}

describe("GetEvalRunUseCase", () => {
  it("answers the run as its grid of cases and trials", () => {
    const view = setup(aRun()).execute(new GetEvalRunQuery("e_1"));
    expect(view).toMatchObject({
      run: { id: "e_1" },
      passAt1: 1,
      cases: [{ caseId: "c1", trials: [{ trial: 1, taskId: "t_1" }] }],
    });
  });

  it("answers null for an unknown run", () => {
    expect(setup(aRun()).execute(new GetEvalRunQuery("nope"))).toBeNull();
  });

  it("answers an outsider the totals only of a held-out run", () => {
    const useCase = setup(aRun({ suite: "holdout" }));
    const outside = useCase.execute(new GetEvalRunQuery("e_1", true));
    expect(outside).toMatchObject({ heldOut: true, passAt1: 1 });
    expect(outside).not.toHaveProperty("cases");
    expect(useCase.execute(new GetEvalRunQuery("e_1"))).toHaveProperty("cases");
  });
});
