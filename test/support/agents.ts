// What `main` builds for a project folder, for tests: its repositories, which a
// test can replace or spy on, and the use cases over them.

import { FsAgentRepository } from "../../src/adapters/out/definitions/fs-agent.repository.ts";
import { FsPluginRepository } from "../../src/adapters/out/definitions/fs-plugin.repository.ts";
import { FsTeamRepository } from "../../src/adapters/out/definitions/fs-team.repository.ts";
import { FsWorkflowRepository } from "../../src/adapters/out/definitions/fs-workflow.repository.ts";
import type { AgentRepository } from "../../src/core/agent/ports/out/agent.repository.ts";
import type { TeamRepository } from "../../src/core/agent/ports/out/team.repository.ts";
import type { EntityDeps } from "../../src/core/engine/entity-use-cases.ts";
import {
  corePluginRoot,
  type PluginRoot,
  type PluginRoots,
} from "../../src/core/plugin/domain/model/plugin-root.ts";
import type { PluginRepository } from "../../src/core/plugin/ports/out/plugin.repository.ts";
import type { WorkflowRepository } from "../../src/core/workflow/ports/out/workflow.repository.ts";
import { ReadWorkflowUseCase } from "../../src/core/workflow/queries/read-workflow/read-workflow.use-case.ts";
import { agentModule } from "../../src/main/agent.module.ts";
import { pluginModule } from "../../src/main/plugin.module.ts";

/** A project folder: its repositories and where it is. */
export type TestProject = {
  agents: AgentRepository;
  teams: TeamRepository;
  plugins: PluginRepository;
  workflows: WorkflowRepository;
  root: PluginRoot;
  agentsDir: string;
};

/** The project of `agentsDir` and of every root in `pluginRoots`, read from disk. */
export const fsProject = (
  agentsDir: string,
  pluginRoots: PluginRoots = [],
  memoryDir?: string,
): TestProject => ({
  agents: new FsAgentRepository(agentsDir, pluginRoots, memoryDir),
  teams: new FsTeamRepository(agentsDir, pluginRoots),
  plugins: new FsPluginRepository(pluginRoots),
  workflows: new FsWorkflowRepository(agentsDir, pluginRoots),
  root: corePluginRoot(agentsDir),
  agentsDir,
});

/** The fields of the server's deps that come from the project (ADR 0206). */
export const projectDeps = (
  project: TestProject,
): EntityDeps & { workflows: WorkflowRepository } => ({
  agents: agentModule(project),
  ...pluginModule(project),
  workflows: project.workflows,
  readWorkflow: new ReadWorkflowUseCase(project.workflows, project.agentsDir),
  projectRoot: project.root,
  agentsDir: project.agentsDir,
});
