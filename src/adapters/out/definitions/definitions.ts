import {
  corePluginRoot,
  type PluginRoots,
} from "../../../core/plugin/domain/model/plugin-root.ts";
import type { Definitions } from "../../../ports/definitions.ts";
import { FsAgentRepository } from "./fs-agent.repository.ts";
import { FsPluginRepository } from "./fs-plugin.repository.ts";
import { FsTeamRepository } from "./fs-team.repository.ts";
import { FsWorkflowRepository } from "./fs-workflow.repository.ts";

/**
 * The definitions of the project whose agents are in `agentsDir`, read from its
 * folders, plus those of every plugin root in `pluginRoots` (ADR 0154). The
 * list is read on every call, so a root added to it applies on the next one.
 */
export function fsDefinitions(
  agentsDir: string,
  pluginRoots: PluginRoots = [],
): Definitions {
  const agents = new FsAgentRepository(agentsDir, pluginRoots);
  const teams = new FsTeamRepository(agentsDir, pluginRoots);
  const plugins = new FsPluginRepository(pluginRoots);
  const workflows = new FsWorkflowRepository(agentsDir, pluginRoots);
  return {
    agentsDir,
    root: corePluginRoot(agentsDir),
    teamsDir: teams.dir,
    teams: () => teams.all(),
    plugins: () => plugins.all(),
    hasAgent: (id) => agents.has(id),
    spec: (id) => agents.find(id),
    specs: (workspace) => agents.all(workspace),
    workflows: () => workflows.workflows(),
    workflow: (dir) => workflows.workflow(dir),
    workflowSteps: (dir) => workflows.workflowSteps(dir),
    workflowAt: (dir, path, root) => workflows.workflowAt(dir, path, root),
    workflowFile: (wf, file) => workflows.workflowFile(wf, file),
  };
}
