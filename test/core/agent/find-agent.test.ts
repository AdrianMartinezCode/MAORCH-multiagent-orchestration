import { describe, expect, it } from "vitest";
import { FindAgentQuery } from "../../../src/core/agent/queries/find-agent/find-agent.query.ts";
import { FindAgentUseCase } from "../../../src/core/agent/queries/find-agent/find-agent.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

describe("FindAgentUseCase", () => {
  const spec = anAgentSpec({ id: "a" });
  const useCase = new FindAgentUseCase(
    new InMemoryAgentRepository([
      { id: "a", spec },
      { id: "broken", spec: null },
    ]),
  );
  const find = (id: string) => useCase.execute(new FindAgentQuery(id));

  it("returns the spec of a known agent", () => {
    expect(find("a")).toEqual(spec);
  });

  it("returns null for an unknown agent", () => {
    expect(find("no")).toBeNull();
  });

  it("returns null for a broken agent", () => {
    expect(find("broken")).toBeNull();
  });
});
