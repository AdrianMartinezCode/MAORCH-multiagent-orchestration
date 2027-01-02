// Every registered plugin with its trust, agents and load errors, read fresh.
import { brokenReason } from "../../domain/model/plugin.ts";
import {
  brokenPluginView,
  type PluginView,
  pluginView,
} from "../../domain/model/plugin-view.ts";
import type { ListRegisteredPluginsPort } from "../../ports/in/list-registered-plugins.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { PluginWorkflowReader } from "../../ports/out/plugin-workflow.reader.ts";
import type { ListRegisteredPluginsQuery } from "./list-registered-plugins.query.ts";

export class ListRegisteredPluginsUseCase implements ListRegisteredPluginsPort {
  constructor(
    private readonly registry: Pick<PluginEntryRepository, "read">,
    private readonly source: Pick<
      PluginSourceReader,
      "presence" | "inspect" | "trustOf"
    >,
    private readonly serverRoot: string,
    private readonly workflows?: PluginWorkflowReader,
  ) {}

  execute(_query: ListRegisteredPluginsQuery): PluginView[] {
    return this.registry.read().map((entry) => {
      const broken = brokenReason(entry, this.source.presence(entry.path));
      if (broken) return brokenPluginView(entry, broken);
      const found = this.source.inspect(
        entry.path,
        this.serverRoot,
        entry.trustedHash,
      );
      const view = pluginView(
        entry,
        found,
        this.source.trustOf(entry.path, entry.trustedHash),
      );
      const shapes = this.workflows?.of(entry.path) ?? [];
      return shapes.length > 0 ? { ...view, shapes } : view;
    });
  }
}
