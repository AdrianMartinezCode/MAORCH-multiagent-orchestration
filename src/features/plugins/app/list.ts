import {
  brokenPluginView,
  type PluginView,
  pluginView,
} from "../domain/model/plugin-view.ts";
import type { PluginsDeps } from "./deps.ts";
import { brokenReason } from "./roots.ts";

export type { PluginView };

/** Every registered plugin with its trust, agents and load errors, read fresh. */
export function list(deps: PluginsDeps): PluginView[] {
  return deps.registry.read().map((entry) => {
    const broken = brokenReason(deps, entry);
    if (broken) return brokenPluginView(entry, broken);
    const found = deps.source.inspect(
      entry.path,
      deps.serverRoot,
      entry.trustedHash,
    );
    return pluginView(
      entry,
      found,
      deps.source.trustOf(entry.path, entry.trustedHash),
    );
  });
}
