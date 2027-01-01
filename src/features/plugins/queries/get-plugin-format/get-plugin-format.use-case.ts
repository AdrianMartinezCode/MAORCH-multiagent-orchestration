// How to write a plugin by hand: layout, manifest, load errors, limits and the
// rule catalogue.
import { formatWith, type PluginFormat } from "../../domain/model/format.ts";
import type { GetPluginFormatPort } from "../../ports/in/get-plugin-format.port.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { GetPluginFormatQuery } from "./get-plugin-format.query.ts";

export class GetPluginFormatUseCase implements GetPluginFormatPort {
  constructor(
    private readonly source: Pick<PluginSourceReader, "catalogue">,
    /** The frontmatter keys a plugin agent may not set (`coreOnly`). */
    private readonly coreOnlyKeys: readonly string[],
  ) {}

  execute(_query: GetPluginFormatQuery): PluginFormat {
    return formatWith(this.source.catalogue(), this.coreOnlyKeys);
  }
}
