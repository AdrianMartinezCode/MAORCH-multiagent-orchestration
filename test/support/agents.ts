// What `main` builds over the fs repositories, built over a test's
// `Definitions`. Every call reaches `definitions` when it is made, so a test
// that replaces or spies on one of its methods is still heard.

import {
  loadAgents,
  pluginAgents,
} from "../../src/adapters/out/definitions/agents.ts";
import type { AgentRepository } from "../../src/core/agent/ports/out/agent.repository.ts";
import type { TeamRepository } from "../../src/core/agent/ports/out/team.repository.ts";
import type { EntityDeps } from "../../src/core/app/act.ts";
import type { PluginRepository } from "../../src/core/plugin/ports/out/plugin.repository.ts";
import { agentModule } from "../../src/main/agent.module.ts";
import { pluginModule } from "../../src/main/plugin.module.ts";
import type { Definitions } from "../../src/ports/definitions.ts";

export const definitionsRepositories = (
  definitions: Definitions,
  memoryRoot?: string,
): {
  agents: AgentRepository;
  teams: TeamRepository;
  plugins: PluginRepository;
} => ({
  agents: {
    has: (id) => definitions.hasAgent(id),
    find: (id) => definitions.spec(id),
    all: (workspace) => definitions.specs(workspace),
    folders: () => [
      ...loadAgents(definitions.agentsDir, memoryRoot),
      ...pluginAgents(
        definitions.plugins().plugins,
        definitions.agentsDir,
        memoryRoot,
      ),
    ],
  },
  teams: {
    get dir() {
      return definitions.teamsDir;
    },
    all: () => definitions.teams(),
  },
  plugins: { all: () => definitions.plugins() },
});

/** `definitions` with what stands beside it, as `post` and the notices take them. */
export const definitionDeps = (definitions: Definitions) => ({
  definitions,
  ...agentApi(definitions),
});

/** The fields that stand beside `definitions` in the server's deps (ADR 0206). */
export const agentApi = (
  definitions: Definitions,
  memoryRoot?: string,
): EntityDeps => {
  const repositories = definitionsRepositories(definitions, memoryRoot);
  return {
    agents: agentModule(repositories),
    ...pluginModule(repositories),
    workflows: definitions,
    projectRoot: definitions.root,
    agentsDir: definitions.agentsDir,
  };
};
