import type {
  LoadedPlugin,
  PluginLoad,
} from "../../../src/core/plugin/domain/model/plugin-manifest.ts";
import type { PluginRepository } from "../../../src/core/plugin/ports/out/plugin.repository.ts";
import type { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";

export class InMemoryPluginRepository implements PluginRepository {
  constructor(
    private readonly plugins: LoadedPlugin[],
    private readonly errors: AgentConfigError[] = [],
  ) {}

  put(plugin: LoadedPlugin): void {
    const at = this.plugins.findIndex(
      (p) => p.manifest.id === plugin.manifest.id,
    );
    if (at < 0) this.plugins.push(plugin);
    else this.plugins[at] = plugin;
  }

  all(): PluginLoad {
    return { plugins: [...this.plugins], errors: [...this.errors] };
  }
}
