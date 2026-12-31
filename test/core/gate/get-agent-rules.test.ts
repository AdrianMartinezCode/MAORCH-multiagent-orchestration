import { describe, expect, it, vi } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import { GetAgentRulesQuery } from "../../../src/core/gate/queries/get-agent-rules/get-agent-rules.query.ts";
import { GetAgentRulesUseCase } from "../../../src/core/gate/queries/get-agent-rules/get-agent-rules.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

function setup() {
  const facts = vi.fn((spec: AgentSpec) => [`agent(${spec.id})`]);
  const useCase = new GetAgentRulesUseCase({
    facts,
    files: () => ["core/gate.pl"],
  });
  return { useCase, facts };
}

describe("GetAgentRulesUseCase", () => {
  it("gives the agent's facts and the rule files", () => {
    const { useCase } = setup();
    expect(useCase.execute(new GetAgentRulesQuery(anAgentSpec()))).toEqual({
      facts: ["agent(worker)"],
      files: ["core/gate.pl"],
    });
  });

  it("gives no facts but the same files for a broken agent", () => {
    const { useCase, facts } = setup();
    expect(useCase.execute(new GetAgentRulesQuery())).toEqual({
      facts: [],
      files: ["core/gate.pl"],
    });
    expect(facts).not.toHaveBeenCalled();
  });
});
