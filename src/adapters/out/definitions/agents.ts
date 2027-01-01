// The agents of a project and of its plugins, one reader per folder.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import { within } from "../../../core/plugin/domain/model/plugin-code.ts";
import type { PluginScope } from "../../../core/plugin/domain/model/plugin-id.ts";
import type { LoadedPlugin } from "../../../core/plugin/domain/model/plugin-manifest.ts";
import type {
  PluginRoot,
  PluginRoots,
} from "../../../core/plugin/domain/model/plugin-root.ts";
import { realPath } from "../git/git-workspace.gateway.ts";
import { scopeOf } from "./agent-names.ts";
import { FsAgentFolderReader } from "./fs-agent-folder.reader.ts";
import { loadPlugins } from "./plugins.ts";

/**
 * `specs` without the plugin agents whose repo does not hold `workspace`
 * (ADR 0164); core's agents stay. Same test as the gate's `inside/2`: both
 * paths with symlinks followed, the workspace is the repo or below it.
 */
export function specsAt(specs: AgentSpec[], workspace: string): AgentSpec[] {
  const at = realPath(workspace);
  return specs.filter(
    (s) => !s.plugin || !s.repoDir || within(realPath(s.repoDir), at),
  );
}

/**
 * One folder reader per subfolder of `root` that has an `agent.md`, sorted by id.
 * `pluginRoot` names the plugin the folder belongs to (core's when unset).
 */
export function loadAgents(
  root: string,
  memoryRoot?: string,
  pluginRoot?: PluginRoot,
  plugin?: PluginScope,
  pluginRoots?: PluginRoots,
): FsAgentFolderReader[] {
  return readdirSync(root, { withFileTypes: true })
    .filter(
      (e) => e.isDirectory() && existsSync(join(root, e.name, "agent.md")),
    )
    .map((e) => e.name)
    .sort()
    .map(
      (name) =>
        new FsAgentFolderReader({
          dir: join(root, name),
          ...(memoryRoot && { memoryRoot }),
          ...(pluginRoot && { root: pluginRoot }),
          ...(plugin && { plugin }),
          ...(pluginRoots && { pluginRoots }),
        }),
    );
}

/** The agents of core, then of each plugin root in the list (E2 fills it from the registry). */
export function loadAllAgents(
  agentsDir: string,
  pluginRoots: PluginRoots,
  memoryRoot?: string,
): FsAgentFolderReader[] {
  return [
    ...loadAgents(agentsDir, memoryRoot, undefined, undefined, pluginRoots),
    ...pluginAgents(loadPlugins(pluginRoots).plugins, agentsDir, memoryRoot),
  ];
}

/** The agents of each loaded plugin; every part of a plugin is optional, `agents/` too. */
export function pluginAgents(
  plugins: LoadedPlugin[],
  agentsDir: string,
  memoryRoot?: string,
): FsAgentFolderReader[] {
  return plugins.flatMap((p) =>
    existsSync(p.agentsDir)
      ? loadAgents(p.agentsDir, memoryRoot, p.root, scopeOf(p, agentsDir))
      : [],
  );
}

/** The specs of the agents that load; a broken one is left out. */
export function loadable(agents: FsAgentFolderReader[]): AgentSpec[] {
  return agents.flatMap((agent) => {
    try {
      return [agent.load()];
    } catch {
      return [];
    }
  });
}

/** Every agent spec that loads; a broken agent.md is left out, not fatal. */
export function loadSpecs(root: string, memoryRoot?: string): AgentSpec[] {
  return loadable(loadAgents(root, memoryRoot));
}

/** `loadSpecs` over core and every plugin root. */
export function loadAllSpecs(
  agentsDir: string,
  pluginRoots: PluginRoots,
  memoryRoot?: string,
): AgentSpec[] {
  return loadable(loadAllAgents(agentsDir, pluginRoots, memoryRoot));
}
