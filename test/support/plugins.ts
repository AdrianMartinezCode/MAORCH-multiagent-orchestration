// The plugin use cases over the real adapters, one function each, for tests that
// work on a registry file and git repos. The names are the ones of the use cases'
// verbs, so a test reads as the act it does.
import { SqliteUnitOfWork } from "../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { AnnounceEndedThreadsPort } from "../../src/core/message/ports/in/announce-ended-threads.port.ts";
import type { Clock } from "../../src/core/shared/clock.ts";
import type { EventPublisher } from "../../src/core/shared/event.publisher.ts";
import { RecordTaskEventUseCase } from "../../src/core/task/commands/record-task-event/record-task-event.use-case.ts";
import type { ApplyTaskChangesPort } from "../../src/core/task/ports/in/apply-task-changes.port.ts";
import { ListTasksUseCase } from "../../src/core/task/queries/list-tasks/list-tasks.use-case.ts";
import { DisablePluginCommand } from "../../src/features/plugins/commands/disable-plugin/disable-plugin.command.ts";
import { DisablePluginUseCase } from "../../src/features/plugins/commands/disable-plugin/disable-plugin.use-case.ts";
import { EnablePluginCommand } from "../../src/features/plugins/commands/enable-plugin/enable-plugin.command.ts";
import { EnablePluginUseCase } from "../../src/features/plugins/commands/enable-plugin/enable-plugin.use-case.ts";
import { RegisterPluginCommand } from "../../src/features/plugins/commands/register-plugin/register-plugin.command.ts";
import { RegisterPluginUseCase } from "../../src/features/plugins/commands/register-plugin/register-plugin.use-case.ts";
import { TrustPluginCommand } from "../../src/features/plugins/commands/trust-plugin/trust-plugin.command.ts";
import { TrustPluginUseCase } from "../../src/features/plugins/commands/trust-plugin/trust-plugin.use-case.ts";
import { UnregisterPluginCommand } from "../../src/features/plugins/commands/unregister-plugin/unregister-plugin.command.ts";
import { UnregisterPluginUseCase } from "../../src/features/plugins/commands/unregister-plugin/unregister-plugin.use-case.ts";
import { UntrustPluginCommand } from "../../src/features/plugins/commands/untrust-plugin/untrust-plugin.command.ts";
import { UntrustPluginUseCase } from "../../src/features/plugins/commands/untrust-plugin/untrust-plugin.use-case.ts";
import type { PluginEntryRepository } from "../../src/features/plugins/ports/out/plugin-entry.repository.ts";
import type { PluginSourceReader } from "../../src/features/plugins/ports/out/plugin-source.reader.ts";
import { ListLoadableRootsQuery } from "../../src/features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import { ListLoadableRootsUseCase } from "../../src/features/plugins/queries/list-loadable-roots/list-loadable-roots.use-case.ts";
import { ListRegisteredPluginsQuery } from "../../src/features/plugins/queries/list-registered-plugins/list-registered-plugins.query.ts";
import { ListRegisteredPluginsUseCase } from "../../src/features/plugins/queries/list-registered-plugins/list-registered-plugins.use-case.ts";
import { ValidatePluginQuery } from "../../src/features/plugins/queries/validate-plugin/validate-plugin.query.ts";
import { ValidatePluginUseCase } from "../../src/features/plugins/queries/validate-plugin/validate-plugin.use-case.ts";
import type { Repositories } from "../../src/main/repositories.ts";

export type PluginsDeps = {
  registry: PluginEntryRepository;
  source: PluginSourceReader;
  clock: Clock;
  serverRoot: string;
  coreAgents: () => string[];
  tasks: {
    store: Repositories;
    applyTaskChanges: ApplyTaskChangesPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
    events?: EventPublisher;
  };
};

export const register = (
  d: PluginsDeps,
  req: { path: string; workspaces?: string[] },
) =>
  new RegisterPluginUseCase(
    d.registry,
    d.source,
    d.clock,
    new RecordTaskEventUseCase(d.tasks.store.tasks),
  ).execute(new RegisterPluginCommand(req.path, req.workspaces));

export const unregister = (
  d: PluginsDeps,
  id: string,
  opts: { force?: boolean },
) =>
  new UnregisterPluginUseCase(
    d.registry,
    new ListTasksUseCase(d.tasks.store.tasks),
    d.tasks.applyTaskChanges,
    d.tasks.announceEndedThreads,
    new SqliteUnitOfWork(d.tasks.store),
    d.tasks.events,
  ).execute(new UnregisterPluginCommand(id, opts.force));

export const enable = (d: PluginsDeps, id: string) =>
  new EnablePluginUseCase(d.registry).execute(new EnablePluginCommand(id));

export const disable = (d: PluginsDeps, id: string) =>
  new DisablePluginUseCase(d.registry).execute(new DisablePluginCommand(id));

export const trust = (d: PluginsDeps, id: string) =>
  new TrustPluginUseCase(d.registry, d.source).execute(
    new TrustPluginCommand(id),
  );

export const untrust = (d: PluginsDeps, id: string) =>
  new UntrustPluginUseCase(d.registry).execute(new UntrustPluginCommand(id));

export const list = (d: PluginsDeps) =>
  new ListRegisteredPluginsUseCase(d.registry, d.source, d.serverRoot).execute(
    new ListRegisteredPluginsQuery(),
  );

export const validate = (d: PluginsDeps, target: string) =>
  new ValidatePluginUseCase(
    d.registry,
    d.source,
    { ids: d.coreAgents },
    d.serverRoot,
  ).execute(new ValidatePluginQuery(target));

export const loadableRoots = (
  d: Pick<PluginsDeps, "registry" | "source" | "serverRoot">,
) =>
  new ListLoadableRootsUseCase(d.registry, d.source, d.serverRoot).execute(
    new ListLoadableRootsQuery(),
  );
