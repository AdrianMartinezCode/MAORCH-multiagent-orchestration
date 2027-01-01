import {
  requireAbsoluteRepo,
  type Scaffold,
  scaffoldIn,
} from "../domain/model/scaffold.ts";
import type { PluginsDeps } from "./deps.ts";

export type { Scaffold };

/**
 * The starting files of a plugin for `repo`. Writes nothing: `scaffold_plugin`
 * hands them to the session, `plugins scaffold` writes them.
 */
export function scaffold(
  deps: Pick<PluginsDeps, "source">,
  req: { repo: string; id: string; agents?: string[] },
): Scaffold {
  requireAbsoluteRepo(req.repo);
  const files = scaffoldIn(deps.source.template(), req);
  return {
    repo: req.repo,
    files,
    existing: files.map((f) => f.path).filter((p) => deps.source.exists(p)),
  };
}
