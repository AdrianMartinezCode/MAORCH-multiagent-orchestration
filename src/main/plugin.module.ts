// The plugins' use cases, built by hand over their repository (ADR 0206).

import type { ListPluginsPort } from "../core/plugin/ports/in/list-plugins.port.ts";
import type { PluginRepository } from "../core/plugin/ports/out/plugin.repository.ts";
import { ListPluginsUseCase } from "../core/plugin/queries/list-plugins/list-plugins.use-case.ts";

export function pluginModule({ plugins }: { plugins: PluginRepository }): {
  listPlugins: ListPluginsPort;
} {
  return { listPlugins: new ListPluginsUseCase(plugins) };
}
