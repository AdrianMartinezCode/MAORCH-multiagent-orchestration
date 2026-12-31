import type { PluginLoad } from "../../../core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRoots } from "../../../core/plugin/domain/model/plugin-root.ts";
import type { PluginRepository } from "../../../core/plugin/ports/out/plugin.repository.ts";
import { loadPlugins } from "./plugins.ts";

/** The plugins at the roots, a fixed list or the registry's, read on every call. */
export class FsPluginRepository implements PluginRepository {
  constructor(private readonly pluginRoots: PluginRoots = []) {}

  all(): PluginLoad {
    return loadPlugins(this.pluginRoots);
  }
}
