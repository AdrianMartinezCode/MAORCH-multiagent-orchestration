import { describe, expect, it } from "vitest";
import { MatrixTooLargeError } from "../../../src/core/gate/domain/errors/matrix-too-large.error.ts";
import type { MatrixRequest } from "../../../src/core/gate/domain/model/explanation.ts";
import { CompareActionsQuery } from "../../../src/core/gate/queries/compare-actions/compare-actions.query.ts";
import { CompareActionsUseCase } from "../../../src/core/gate/queries/compare-actions/compare-actions.use-case.ts";
import { FakeExplainedActionPolicy } from "../fakes/fake-explained-action.policy.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";

const action = { label: "send", term: "send_message(worker)" };
const agentsOf = (n: number) => Array.from({ length: n }, (_, i) => `a${i}`);

function setup(ids: string[] = ["lead", "worker"]) {
  const policy = new FakeExplainedActionPolicy();
  const rules = new FakeRuleReader();
  rules.ids = ids;
  const useCase = new CompareActionsUseCase(policy, rules);
  const run = (request: Partial<MatrixRequest> = {}) =>
    useCase.execute(
      new CompareActionsQuery({
        actions: [action],
        tainted: false,
        granted: false,
        ...request,
      }),
    );
  return { run, policy };
}

const tooLarge = new MatrixTooLargeError(
  "a matrix is at most 50 agents by 40 actions",
);

describe("CompareActionsUseCase", () => {
  it("returns the policy's matrix of the request", () => {
    const s = setup();
    expect(s.run({ agents: ["worker"] })).toEqual(s.policy.matrix);
    expect(s.policy.matrixRequests).toEqual([
      { agents: ["worker"], actions: [action], tainted: false, granted: false },
    ]);
  });

  it("asks for every agent of the rules when none is named", () => {
    const s = setup();
    s.run();
    expect(s.policy.matrixRequests[0]?.agents).toEqual(["lead", "worker"]);
  });

  it("takes 50 agents and 40 actions", () => {
    const s = setup();
    s.run({ agents: agentsOf(50), actions: Array(40).fill(action) });
    expect(s.policy.matrixRequests).toHaveLength(1);
  });

  it.each([
    ["51 named agents", [], { agents: agentsOf(51) }],
    ["51 agents of the rules", agentsOf(51), {}],
    ["41 actions", [], { actions: Array(41).fill(action) }],
  ])("refuses %s without asking the policy", (_, ids, request) => {
    const s = setup(ids);
    expect(() => s.run(request)).toThrow(tooLarge);
    expect(() => s.run(request)).toThrow(MatrixTooLargeError);
    expect(s.policy.matrixRequests).toEqual([]);
  });
});
