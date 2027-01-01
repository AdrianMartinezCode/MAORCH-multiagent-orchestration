import type { PluginRoot } from "../../../core/plugin/domain/model/plugin-root.ts";
import {
  type PluginEntry,
  brokenReason as reasonFor,
  rootOf,
} from "../domain/model/plugin.ts";
import type { PluginsDeps } from "./deps.ts";

/** Why the entry loads nothing (its repo moved or lost its plugin.md), or null. */
export const brokenReason = (
  deps: Pick<PluginsDeps, "source">,
  entry: PluginEntry,
): string | null => reasonFor(entry, deps.source.presence(entry.path));

/**
 * The roots the stack loads: every enabled plugin that is not broken, with the
 * hash the human trusted (E1b reads it as `trustedHash`). Read on every load.
 */
export function loadableRoots(
  deps: Pick<PluginsDeps, "registry" | "source" | "serverRoot">,
): PluginRoot[] {
  return deps.registry
    .read()
    .filter((e) => e.enabled && brokenReason(deps, e) === null)
    .map((e) => rootOf(e, deps.serverRoot));
}
