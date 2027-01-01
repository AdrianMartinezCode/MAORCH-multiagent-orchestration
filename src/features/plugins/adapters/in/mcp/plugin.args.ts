// The plugin tools that outside sessions and agents with `manages_plugins`
// (`../turn/plugin.tools.ts`, ADR 0160) both have: their names, texts and
// argument schemas, and the arguments read the same way, so both refuse in the
// same words. A leaf module, so neither side imports the other at load time.

import { isAbsolute } from "node:path";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ScaffoldPluginQuery } from "../../../queries/scaffold-plugin/scaffold-plugin.query.ts";

export type ToolText = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export const PLUGIN_FORMAT_SPEC: ToolText = {
  name: "plugin_format",
  description:
    "Returns how to write a project plugin: the .agentbus/ layout, the plugin.md manifest fields, what makes a plugin fail to load, the limits on an outside agent's frontmatter, and the catalogue of rules a plugin may assign. Use it before writing or editing a plugin by hand, to learn what is allowed.",
  inputSchema: { type: "object", properties: {} },
};

export const SCAFFOLD_PLUGIN_SPEC: ToolText = {
  name: "scaffold_plugin",
  description:
    "Returns the starting files of a plugin for a repo, with absolute paths and their text, and which of them already exist. It writes nothing: you write the files, then call validate_plugin. Use it to start agents for a repo that has none; to extend a plugin that exists, edit its files and call validate_plugin.",
  inputSchema: {
    type: "object",
    properties: {
      repo: {
        type: "string",
        description: "Absolute path of the project's git repo",
      },
      id: {
        type: "string",
        description:
          "The plugin id: 1 to 32 characters of a-z, 0-9 and -, such as the project's name. Prefix of its agents (audio gives audio.mixer)",
      },
      agents: {
        type: "array",
        items: { type: "string" },
        description:
          "Agent names to create, the first leading the team (default: one agent named assistant)",
      },
    },
    required: ["repo", "id"],
  },
};

export const VALIDATE_PLUGIN_SPEC: ToolText = {
  name: "validate_plugin",
  description:
    "Loads a plugin and reports its agents, every load error by file and field, and warnings (a plugin agent that a core agent could do the work of, as a sentence; a warning never blocks registering), without registering anything. Use it after any edit to a plugin and before register_plugin, or when an agent of a plugin behaves unexpectedly. Give the repo's path, or the id of a registered plugin.",
  inputSchema: {
    type: "object",
    properties: {
      repo: { type: "string", description: "Absolute path of the repo" },
      id: { type: "string", description: "Id of a registered plugin" },
    },
  },
};

export const LIST_PLUGINS_SPEC: ToolText = {
  name: "list_plugins",
  description:
    "Lists the repos whose agents this server loads: each plugin's id, path, enabled state, trust (none, current or stale), agents and load errors. Use it to see what is loaded, to find the id for unregister_plugin, or to check a plugin after register_plugin.",
  inputSchema: { type: "object", properties: {} },
};

const NO_REGISTRY =
  "this server has no plugin registry (it runs without a database file); use the server started with `pnpm cli serve`";

export const bad = (message: string): never => {
  throw new RefusedError(message, "invalid");
};

/** The registry's use cases; a server without a registry file (a sandbox) says so. */
export const requireRegistry = (plugins: FeatureDeps["features"]["plugins"]) =>
  plugins.registry ?? bad(NO_REGISTRY);

/** A required string argument. */
export function text(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v !== "string" || v.trim() === "") {
    return bad(`${key} is required and must be a non-empty string`);
  }
  return v;
}

/** An optional string argument. */
function optionalText(
  args: Record<string, unknown>,
  key: string,
): string | undefined {
  const v = args[key];
  if (v === undefined) return undefined;
  if (typeof v !== "string" || v.trim() === "") {
    return bad(`${key} must be a non-empty string`);
  }
  return v;
}

/** An absolute path: a session knows its own, and the server's working folder means nothing to it. */
export function absolute(args: Record<string, unknown>, key: string): string {
  const v = text(args, key);
  if (!isAbsolute(v)) bad(`${key} must be an absolute path, got '${v}'`);
  return v;
}

const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((a) => typeof a === "string");

export function scaffoldQuery(
  args: Record<string, unknown>,
): ScaffoldPluginQuery {
  const { agents } = args;
  if (agents !== undefined && !isStrings(agents)) {
    bad("agents must be a list of strings");
  }
  return new ScaffoldPluginQuery(
    absolute(args, "repo"),
    text(args, "id"),
    isStrings(agents) ? agents : undefined,
  );
}

/** The one of `repo` or `id` that `validate_plugin` was given. */
export function validateTarget(args: Record<string, unknown>): string {
  const repo = optionalText(args, "repo");
  const id = optionalText(args, "id");
  const target = repo ?? id;
  if (target === undefined || (repo !== undefined && id !== undefined)) {
    return bad("give exactly one of repo or id");
  }
  if (repo !== undefined && !isAbsolute(repo)) {
    bad(`repo must be an absolute path, got '${repo}'`);
  }
  return target;
}
