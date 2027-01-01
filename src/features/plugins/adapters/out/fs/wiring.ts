// Builds the use cases' deps from a server's files: the registry next to the
// database, the repos on disk, the human's home folder (ADR 0154).
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { systemClock } from "../../../../../adapters/out/system/clock.ts";
import type { PluginRoot } from "../../../../../core/plugin/domain/model/plugin-root.ts";
import type { Clock } from "../../../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { PluginsDeps } from "../../../app/deps.ts";
import { loadableRoots } from "../../../app/roots.ts";
import type { PluginEntryRepository } from "../../../ports/out/plugin-entry.repository.ts";
import { FsPluginEntryRepository } from "./fs-plugin-entry.repository.ts";
import { FsPluginSourceReader } from "./fs-plugin-source.reader.ts";
import { PublishingPluginEntryRepository } from "./publishing-plugin-entry.repository.ts";

/**
 * Where a server keeps its registry: `plugins.json` beside its database, so
 * `data/agents.db` has `data/plugins.json` and a sandbox's own database has
 * its own, empty one.
 */
export const registryFileFor = (db: string | undefined): string =>
  join(dirname(db ?? join("data", "agents.db")), "plugins.json");

/** The repos on disk and the human's home folder, for use cases that need no registry. */
export const diskSource = (): FsPluginSourceReader =>
  // `os.homedir()` reads $HOME on each call, so a test points it at a temp folder.
  new FsPluginSourceReader({ home: homedir() });

/** The core agents: each folder of this server's `agents/` that has an `agent.md` (ADR 0165). */
function coreAgentIds(agentsDir: string): string[] {
  try {
    return readdirSync(agentsDir, { withFileTypes: true })
      .filter(
        (e) =>
          e.isDirectory() && existsSync(join(agentsDir, e.name, "agent.md")),
      )
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

export function pluginsDeps(opts: {
  file: string;
  serverRoot: string;
  store: PluginsDeps["tasks"]["store"];
  tasks: Pick<
    PluginsDeps["tasks"],
    "applyTaskChanges" | "announceEndedThreads"
  >;
  clock?: Clock;
  /** Set where the server's event bus is; the CLI has none and the server polls the file instead. */
  events?: EventPublisher;
}): PluginsDeps {
  const file: PluginEntryRepository = new FsPluginEntryRepository(opts.file);
  return {
    registry: opts.events
      ? new PublishingPluginEntryRepository(file, opts.events)
      : file,
    source: diskSource(),
    clock: opts.clock ?? systemClock,
    serverRoot: opts.serverRoot,
    coreAgents: () => coreAgentIds(join(opts.serverRoot, "agents")),
    tasks: {
      store: opts.store,
      applyTaskChanges: opts.tasks.applyTaskChanges,
      announceEndedThreads: opts.tasks.announceEndedThreads,
      ...(opts.events && { events: opts.events }),
    },
  };
}

/**
 * The registry's loadable plugin roots, read once, for read-only commands that
 * have no server (`pnpm cli gate explain`): the same roots `serve` loads.
 */
export const registeredRoots = (
  file: string,
  serverRoot: string,
): readonly PluginRoot[] =>
  loadableRoots({
    registry: new FsPluginEntryRepository(file),
    source: diskSource(),
    serverRoot,
  });
