import { describe, expect, it } from "vitest";
import { CheckAgentExistsQuery } from "../../../src/core/agent/queries/check-agent-exists/check-agent-exists.query.ts";
import { CheckAgentExistsUseCase } from "../../../src/core/agent/queries/check-agent-exists/check-agent-exists.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

describe("CheckAgentExistsUseCase", () => {
  const useCase = new CheckAgentExistsUseCase(
    new InMemoryAgentRepository([
      { id: "a", spec: anAgentSpec({ id: "a" }) },
      { id: "broken", spec: null },
    ]),
  );
  const exists = (id: string) => useCase.execute(new CheckAgentExistsQuery(id));

  it("is true for a known agent", () => {
    expect(exists("a")).toBe(true);
  });

  it("is true for a broken agent", () => {
    expect(exists("broken")).toBe(true);
  });

  it("is false for an unknown agent", () => {
    expect(exists("no")).toBe(false);
  });
});
