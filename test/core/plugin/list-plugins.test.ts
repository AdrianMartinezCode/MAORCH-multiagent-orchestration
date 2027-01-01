import { describe, expect, it } from "vitest";
import { ListPluginsQuery } from "../../../src/core/plugin/queries/list-plugins/list-plugins.query.ts";
import { ListPluginsUseCase } from "../../../src/core/plugin/queries/list-plugins/list-plugins.use-case.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import { InMemoryPluginRepository } from "../fakes/in-memory-plugin.repository.ts";

describe("ListPluginsUseCase", () => {
  it("returns the plugins and errors of the repository", () => {
    const plugin = {
      manifest: {
        id: "p",
        name: "P",
        version: "1.0.0",
        description: "a plugin",
        contributes: {},
        rules: [],
        workspaces: ["."],
      },
      root: {
        definitionsDir: "/p/.agentbus",
        repoDir: "/p",
        serverRoot: "/r",
      },
      agentsDir: "/p/.agentbus/agents",
    };
    const error = new AgentConfigError("/q/plugin.md", "id", "bad");
    const useCase = new ListPluginsUseCase(
      new InMemoryPluginRepository([plugin], [error]),
    );

    expect(useCase.execute(new ListPluginsQuery())).toEqual({
      plugins: [plugin],
      errors: [error],
    });
  });
});
