// The three roots of a plugin (ADR 0154, decision 2). Every place that needs a
// folder above `agents/` reads one named root from here instead of calling
// `dirname` itself, so a second plugin can give each its own.
import { basename, dirname, resolve } from "node:path";

/** The folder of a repo that holds its plugin. */
export const PLUGIN_DIR = ".agentbus";

/** The folder of a repo that holds core's definitions, when they are not at its root. */
export const DEFINITIONS_DIR = "agentbus";

/**
 * Where a plugin's things live. `definitionsDir` holds `agents/`, `teams/`,
 * `workflows/` and `shared/`, and for core also `rules/`, `config/` and
 * `user/`; `repoDir` is what workspaces are relative to; `serverRoot` is where
 * this server's `data/` is, for a plugin too.
 * For core, `definitionsDir` is the folder that holds `agents/`, and the other
 * two are its repo root (`repoRootOf`).
 */
export type PluginRoot = {
  readonly definitionsDir: string;
  readonly repoDir: string;
  readonly serverRoot: string;
  /**
   * The hash of the plugin's code the human trusted (ADR 0154); none means
   * untrusted. The registry gives it (E2); core's code needs no trust.
   */
  readonly trustedHash?: string;
};

/**
 * The plugin roots a server loads: a fixed list, or a function read on every
 * load so a registry change applies at once (ADR 0154).
 */
export type PluginRoots = readonly PluginRoot[] | (() => readonly PluginRoot[]);

/** The roots now. */
export const rootsNow = (roots: PluginRoots): readonly PluginRoot[] =>
  typeof roots === "function" ? roots() : roots;

/** The repo of core's definitions folder: its parent when named `agentbus`, else itself. */
export const repoRootOf = (definitionsDir: string): string =>
  basename(definitionsDir) === DEFINITIONS_DIR
    ? dirname(definitionsDir)
    : definitionsDir;

/** The roots of core, the project whose agents are in `agentsDir`. */
export function corePluginRoot(agentsDir: string): PluginRoot {
  const definitionsDir = dirname(resolve(agentsDir));
  const repo = repoRootOf(definitionsDir);
  return { definitionsDir, repoDir: repo, serverRoot: repo };
}

/**
 * The roots of the plugin an agent folder belongs to. Right for core agents
 * only: a plugin's agent must be given its plugin's roots instead.
 */
export function pluginRootOfAgent(agentDir: string): PluginRoot {
  return corePluginRoot(agentsDirOf(agentDir));
}

/**
 * The agents folder an agent folder is in, whatever it is named (`--agents
 * ./crew`): the folder itself, not `<definitionsDir>/agents`.
 */
export function agentsDirOf(agentDir: string): string {
  return dirname(resolve(agentDir));
}
