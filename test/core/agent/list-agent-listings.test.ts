import { describe, expect, it } from "vitest";
import { ListAgentListingsQuery } from "../../../src/core/agent/queries/list-agent-listings/list-agent-listings.query.ts";
import { ListAgentListingsUseCase } from "../../../src/core/agent/queries/list-agent-listings/list-agent-listings.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { InMemoryAgentRepository } from "../fakes/in-memory-agent.repository.ts";

describe("ListAgentListingsUseCase", () => {
  const spec = anAgentSpec({ id: "a" });
  const pluginSpec = anAgentSpec({ id: "p.c" });
  const useCase = new ListAgentListingsUseCase(
    new InMemoryAgentRepository([
      { id: "a", spec },
      { id: "broken", spec: null },
      { id: "p.c", spec: pluginSpec, pluginId: "p" },
    ]),
  );
  const list = () => useCase.execute(new ListAgentListingsQuery());

  it("lists every folder in order, with its id, dir and memory root", () => {
    expect(list()).toMatchObject([
      { id: "a", dir: "/agents/a", memoryRoot: "/memory" },
      { id: "broken", dir: "/agents/broken", memoryRoot: "/memory" },
      { id: "p.c", dir: "/agents/p.c", memoryRoot: "/memory" },
    ]);
  });

  it("sets pluginId only on a plugin's agent", () => {
    expect(list().map((l) => ["pluginId" in l, l.pluginId])).toEqual([
      [false, undefined],
      [false, undefined],
      [true, "p"],
    ]);
  });

  it("gives the spec of an agent that loads", () => {
    expect(list().map((l) => l.spec)).toEqual([spec, undefined, pluginSpec]);
  });

  it("gives the thrown value of a broken agent, and no spec", () => {
    const broken = list()[1];
    expect(broken?.error).toBeInstanceOf(AgentConfigError);
    expect(broken).not.toHaveProperty("spec");
  });
});
