// Which folder and plugin an agent id belongs to (ADR 0154).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { AGENT_ID } from "../../../core/agent/domain/model/agent-id.ts";
import {
  type PluginScope,
  pluginOf,
} from "../../../core/plugin/domain/model/plugin-id.ts";
import type { LoadedPlugin } from "../../../core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRoots } from "../../../core/plugin/domain/model/plugin-root.ts";
import { scopeOf } from "./agent-names.ts";
import { loadPlugins } from "./plugins.ts";

/** The plugins are read on every call, so a root added to the list applies on the next one. */
export function definitionFolders(agentsDir: string, pluginRoots: PluginRoots) {
  const plugins = (): LoadedPlugin[] => loadPlugins(pluginRoots).plugins;
  /** Core's agents folder, then each loaded plugin's. */
  const folders = (): {
    agentsDir: string;
    plugin?: LoadedPlugin;
    scope?: PluginScope;
  }[] => [
    { agentsDir },
    ...plugins().map((plugin) => ({
      agentsDir: plugin.agentsDir,
      plugin,
      scope: scopeOf(plugin, agentsDir),
    })),
  ];
  /** Where agent `id` lives: bare ids are core's, `<plugin>.<name>` the plugin's. */
  const locate = (
    id: string,
  ):
    | { dir: string; plugin?: LoadedPlugin; scope?: PluginScope }
    | undefined => {
    if (!AGENT_ID.test(id)) return undefined;
    const plugin = pluginOf(id);
    if (plugin === undefined) {
      const dir = join(agentsDir, id);
      return existsSync(join(dir, "agent.md")) ? { dir } : undefined;
    }
    const owner = folders().find((f) => f.plugin?.manifest.id === plugin);
    if (!owner?.plugin || !owner.scope) return undefined;
    const dir = join(owner.agentsDir, id.slice(plugin.length + 1));
    return existsSync(join(dir, "agent.md"))
      ? { dir, plugin: owner.plugin, scope: owner.scope }
      : undefined;
  };
  return { folders, locate };
}
