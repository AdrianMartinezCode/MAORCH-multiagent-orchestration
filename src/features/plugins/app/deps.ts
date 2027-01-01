import type { AnnounceEndedThreadsPort } from "../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../core/shared/event.publisher.ts";
import type { ApplyTaskChangesPort } from "../../../core/task/ports/in/apply-task-changes.port.ts";
import type {
  Repositories,
  Transactional,
} from "../../../ports/store/store.ts";
import { type PluginEntry, PluginError } from "../domain/plugin.ts";
import type { PluginEntryRepository } from "../ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../ports/out/plugin-source.reader.ts";

/** What every use case of the plugins feature reads and writes. */
export type PluginsDeps = {
  registry: PluginEntryRepository;
  source: PluginSourceReader;
  clock: Clock;
  /** This server's root: where `data/`, `rules/` and `config/` are (ADR 0154, decision 2). */
  serverRoot: string;
  /** The ids of the core agents, for the overlap warning of `validate` (ADR 0165). */
  coreAgents: () => string[];
  /** The tasks `unregister` looks at and cancels. */
  tasks: {
    store: Transactional & Pick<Repositories, "tasks">;
    applyTaskChanges: ApplyTaskChangesPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
    events?: EventPublisher;
  };
};

/** The entry with `id`, or a refusal. */
export function entryOf(deps: PluginsDeps, id: string): PluginEntry {
  const entry = deps.registry.read().find((e) => e.id === id);
  if (!entry) throw new PluginError("unknown_plugin", `no plugin '${id}'`);
  return entry;
}

/** Replaces the entry with `entry.id`, keeping the others; returns it. */
export function replaceEntry(
  deps: PluginsDeps,
  entry: PluginEntry,
): PluginEntry {
  deps.registry.write(
    deps.registry.read().map((e) => (e.id === entry.id ? entry : e)),
  );
  return entry;
}
