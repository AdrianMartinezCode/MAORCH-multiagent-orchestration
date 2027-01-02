// The plugin roots a server loads, built alone because they are asked before the
// rest of the server exists (ADR 0154). `featureUseCases` is given the same use case.
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { PluginRoot } from "../core/plugin/domain/model/plugin-root.ts";
import { FsPluginEntryRepository } from "../features/plugins/adapters/out/fs/fs-plugin-entry.repository.ts";
import { FsPluginSourceReader } from "../features/plugins/adapters/out/fs/fs-plugin-source.reader.ts";
import type { ListLoadableRootsPort } from "../features/plugins/ports/in/list-loadable-roots.port.ts";
import { ListLoadableRootsQuery } from "../features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import { ListLoadableRootsUseCase } from "../features/plugins/queries/list-loadable-roots/list-loadable-roots.use-case.ts";

/**
 * Where a server keeps its registry: `plugins.json` beside its database, so
 * `data/agents.db` has `data/plugins.json` and a sandbox's own database has
 * its own, empty one.
 */
export const registryFileFor = (db: string | undefined): string =>
  join(dirname(db ?? join("data", "agents.db")), "plugins.json");

/**
 * The repos on disk and the human's home folder. `coreAgentsDir` is core's
 * `agents/`, which a plugin's agents are inspected against.
 */
export const diskPluginSource = (
  coreAgentsDir?: string,
): FsPluginSourceReader =>
  new FsPluginSourceReader({
    ...(coreAgentsDir !== undefined && { coreAgentsDir }),
    // `os.homedir()` reads $HOME on each call, so a test points it at a temp folder.
    get home() {
      return homedir();
    },
  });

/**
 * The plugin roots a process loads: `fixed`, then the registry's enabled,
 * unbroken plugins (E2), read on each call. An unreadable registry file loads
 * none of them and is reported once per message, so one bad file does not stop
 * core.
 */
export function registryRoots({
  fixed = [],
  listLoadableRoots,
  warn,
}: {
  fixed?: readonly PluginRoot[];
  listLoadableRoots: ListLoadableRootsPort | undefined;
  warn: (line: string) => void;
}): () => readonly PluginRoot[] {
  if (!listLoadableRoots) return () => fixed;
  let reported = "";
  return () => {
    try {
      return [
        ...fixed,
        ...listLoadableRoots.execute(new ListLoadableRootsQuery()),
      ];
    } catch (err) {
      const message = (err as Error).message;
      if (message !== reported) warn(message);
      reported = message;
      return fixed;
    }
  };
}

/** The loadable roots of the registry at `file`. */
export function pluginRootModule({
  file,
  serverRoot,
}: {
  file: string;
  serverRoot: string;
}): { listLoadableRoots: ListLoadableRootsPort } {
  return {
    listLoadableRoots: new ListLoadableRootsUseCase(
      new FsPluginEntryRepository(file),
      diskPluginSource(),
      serverRoot,
    ),
  };
}
