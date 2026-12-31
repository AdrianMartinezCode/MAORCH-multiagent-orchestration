import { describe, expect, it } from "vitest";
import { ListAgentSpecsQuery } from "../../../src/core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { ListAgentSpecsUseCase } from "../../../src/core/agent/queries/list-agent-specs/list-agent-specs.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

describe("ListAgentSpecsUseCase", () => {
  const core = anAgentSpec({ id: "a" });
  const plugin = anAgentSpec({ id: "p.b", repoDir: "/other" });
  const useCase = new ListAgentSpecsUseCase(
    new InMemoryAgentRepository([
      { id: "a", spec: core },
      { id: "broken", spec: null },
      { id: "p.b", spec: plugin, pluginId: "p" },
    ]),
  );
  const list = (workspace?: string) =>
    useCase.execute(new ListAgentSpecsQuery(workspace));

  it("returns every agent that loads, without the broken ones", () => {
    expect(list()).toEqual([core, plugin]);
  });

  it("passes the workspace to the repository", () => {
    expect(list("/repo")).toEqual([core]);
  });
});
