import { formatWith, type PluginFormat } from "../domain/model/format.ts";
import type { PluginsDeps } from "./deps.ts";

export type { PluginFormat };

/** How to write a plugin by hand: layout, manifest, load errors, limits and the rule catalogue. */
export function pluginFormat(deps: Pick<PluginsDeps, "source">): PluginFormat {
  return formatWith(deps.source.catalogue());
}
