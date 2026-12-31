import type { PluginLoad } from "../../domain/model/plugin-manifest.ts";
import type { ListPluginsPort } from "../../ports/in/list-plugins.port.ts";
import type { PluginRepository } from "../../ports/out/plugin.repository.ts";
import type { ListPluginsQuery } from "./list-plugins.query.ts";

export class ListPluginsUseCase implements ListPluginsPort {
  constructor(private readonly plugins: PluginRepository) {}

  execute(_query: ListPluginsQuery): PluginLoad {
    return this.plugins.all();
  }
}
