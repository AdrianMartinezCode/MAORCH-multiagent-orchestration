import { describe, expect, it } from "vitest";
import { UnknownGateAgentError } from "../../../src/core/gate/domain/errors/unknown-gate-agent.error.ts";
import { ExplainActionQuery } from "../../../src/core/gate/queries/explain-action/explain-action.query.ts";
import { ExplainActionUseCase } from "../../../src/core/gate/queries/explain-action/explain-action.use-case.ts";
import { FakeExplainedActionPolicy } from "../fakes/fake-explained-action.policy.ts";

const REQUEST = { agent: "boss", action: "send_message(worker)" };

function setup() {
  const policy = new FakeExplainedActionPolicy();
  const useCase = new ExplainActionUseCase(policy);
  const run = () => useCase.execute(new ExplainActionQuery(REQUEST));
  return { run, policy };
}

describe("ExplainActionUseCase", () => {
  it("returns the policy's explanation of the request", () => {
    const s = setup();
    expect(s.run()).toEqual(s.policy.explanation);
    expect(s.policy.requests).toEqual([REQUEST]);
  });

  it("lets the policy's errors through", () => {
    const s = setup();
    s.policy.failure = new UnknownGateAgentError("no agent 'boss'");
    expect(s.run).toThrow(UnknownGateAgentError);
  });
});
