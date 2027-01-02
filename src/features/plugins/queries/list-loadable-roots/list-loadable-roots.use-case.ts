// The roots the stack loads: every enabled plugin that is not broken, with the
// hash the human trusted. Read on every load.
import type { PluginRoot } from "../../../../core/plugin/domain/model/plugin-root.ts";
import { brokenReason, rootOf } from "../../domain/model/plugin.ts";
import type { ListLoadableRootsPort } from "../../ports/in/list-loadable-roots.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { ListLoadableRootsQuery } from "./list-loadable-roots.query.ts";

export class ListLoadableRootsUseCase implements ListLoadableRootsPort {
  constructor(
    private readonly registry: Pick<PluginEntryRepository, "read">,
    private readonly source: Pick<PluginSourceReader, "presence">,
    private readonly serverRoot: string,
  ) {}

  execute(_query: ListLoadableRootsQuery): PluginRoot[] {
    return this.registry
      .read()
      .filter(
        (e) =>
          e.enabled && brokenReason(e, this.source.presence(e.path)) === null,
      )
      .map((e) => rootOf(e, this.serverRoot));
  }
}
