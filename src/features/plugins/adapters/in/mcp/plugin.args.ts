// The arguments of the plugin tools, read the same way for outside sessions and
// for agents with `manages_plugins` (ADR 0160), so both refuse in the same words.

import { isAbsolute } from "node:path";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ScaffoldPluginQuery } from "../../../queries/scaffold-plugin/scaffold-plugin.query.ts";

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
