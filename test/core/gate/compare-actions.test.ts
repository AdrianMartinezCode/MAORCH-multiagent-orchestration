import { describe, expect, it } from "vitest";
import { CompareActionsQuery } from "../../../src/core/gate/queries/compare-actions/compare-actions.query.ts";
import { CompareActionsUseCase } from "../../../src/core/gate/queries/compare-actions/compare-actions.use-case.ts";
import { FakeExplainedActionPolicy } from "../fakes/fake-explained-action.policy.ts";

describe("CompareActionsUseCase", () => {
  it("returns the policy's matrix of the request", () => {
    const policy = new FakeExplainedActionPolicy();
    const request = {
      actions: [{ label: "send", term: "send_message(worker)" }],
      tainted: false,
      granted: false,
    };
    const matrix = new CompareActionsUseCase(policy).execute(
      new CompareActionsQuery(request),
    );
    expect(matrix).toEqual(policy.matrix);
    expect(policy.matrixRequests).toEqual([request]);
  });
});
