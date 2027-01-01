// The starting files of a plugin for a repo. Writes nothing.
import {
  requireAbsoluteRepo,
  type Scaffold,
  scaffoldIn,
} from "../../domain/model/scaffold.ts";
import type { ScaffoldPluginPort } from "../../ports/in/scaffold-plugin.port.ts";
import type { PluginSourceReader } from "../../ports/out/plugin-source.reader.ts";
import type { ScaffoldPluginQuery } from "./scaffold-plugin.query.ts";

export class ScaffoldPluginUseCase implements ScaffoldPluginPort {
  constructor(
    private readonly source: Pick<PluginSourceReader, "template" | "exists">,
  ) {}

  execute({ repo, id, agents }: ScaffoldPluginQuery): Scaffold {
    requireAbsoluteRepo(repo);
    const files = scaffoldIn(this.source.template(), {
      repo,
      id,
      ...(agents && { agents }),
    });
    return {
      repo,
      files,
      existing: files.map((f) => f.path).filter((p) => this.source.exists(p)),
    };
  }
}
