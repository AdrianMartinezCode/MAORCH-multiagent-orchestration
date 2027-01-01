import { join } from "node:path";
import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { EntityDeps } from "../core/engine/entity-use-cases.ts";
import type { FeatureToolRepositories } from "../core/engine/tool-call/tool-call-context.ts";
import type { AnnounceEndedThreadsPort } from "../core/message/ports/in/announce-ended-threads.port.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import type { ApplyTaskChangesPort } from "../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../core/task/ports/in/list-task-events-of-type.port.ts";
import type { ListTasksPort } from "../core/task/ports/in/list-tasks.port.ts";
import type { RecordTaskEventPort } from "../core/task/ports/in/record-task-event.port.ts";
import { installFeatures } from "../features/adapter-registry.ts";
import { ClaudePersonalNotesReader } from "../features/memory/adapters/out/fs/claude-personal-notes.reader.ts";
import { FsTopicRepository } from "../features/memory/adapters/out/fs/fs-topic.repository.ts";
import { memoryModule } from "../features/memory/index.ts";
import { planModule } from "../features/plans/index.ts";
import { FsCoreAgentReader } from "../features/plugins/adapters/out/fs/fs-core-agent.reader.ts";
import { FsPluginEntryRepository } from "../features/plugins/adapters/out/fs/fs-plugin-entry.repository.ts";
import { PublishingPluginEntryRepository } from "../features/plugins/adapters/out/fs/publishing-plugin-entry.repository.ts";
import { GitPluginLandingGateway } from "../features/plugins/adapters/out/git/git-plugin-landing.gateway.ts";
import {
  type PluginModuleDeps,
  pluginModule,
} from "../features/plugins/index.ts";
import type { ListLoadableRootsPort } from "../features/plugins/ports/in/list-loadable-roots.port.ts";
import type { FeatureUseCases } from "../features/types.ts";
import { FEATURES } from "./feature-list.ts";
import { messageReadsModule } from "./message.module.ts";
import { diskPluginSource, pluginRootModule } from "./plugin-root.module.ts";

/**
 * Installs the features. Each entry calls it once: `main/cli.ts` and
 * `startStack`; calling it again is harmless.
 */
export function wireFeatures(): void {
  installFeatures(FEATURES);
}

/** What the features' use cases are built from. */
export type FeatureUseCasesDeps = EntityDeps & {
  store: FeatureToolRepositories;
  clock: Clock;
  ids: IdGenerator;
  events?: EventPublisher | undefined;
  /** Where agents' notes live; the default `data/memory` when unset. */
  memoryRoot?: string;
  /** The plugin registry file; none means this server has no registry. */
  pluginsFile?: string;
  findTaskChain: FindTaskChainPort;
  findThreadTask: FindThreadTaskPort;
  listRecentTasks: ListRecentTasksPort;
  listSubtasks: ListSubtasksPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
  recordTaskEvent: RecordTaskEventPort;
  listTasks: ListTasksPort;
  applyTaskChanges: ApplyTaskChangesPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  /** The one `main` already built for `pluginsFile`; built here when it has none. */
  listLoadableRoots?: ListLoadableRootsPort;
};

function pluginUseCases(deps: FeatureUseCasesDeps) {
  const { pluginsFile, events, projectRoot } = deps;
  const { serverRoot } = projectRoot;
  let registry: PluginModuleDeps["registry"] = null;
  if (pluginsFile !== undefined) {
    const file = new FsPluginEntryRepository(pluginsFile);
    registry = {
      entries: events
        ? new PublishingPluginEntryRepository(file, events)
        : file,
      listLoadableRoots:
        deps.listLoadableRoots ??
        pluginRootModule({ file: pluginsFile, serverRoot }).listLoadableRoots,
    };
  }
  return pluginModule({
    registry,
    source: diskPluginSource(),
    landing: new GitPluginLandingGateway(),
    coreAgents: new FsCoreAgentReader(join(serverRoot, "agents")),
    serverRoot,
    clock: deps.clock,
    events,
    unitOfWork: new SqliteUnitOfWork(deps.store),
    listTasks: deps.listTasks,
    applyTaskChanges: deps.applyTaskChanges,
    announceEndedThreads: deps.announceEndedThreads,
    recordTaskEvent: deps.recordTaskEvent,
    listTaskEventsOfType: deps.listTaskEventsOfType,
  });
}

/** The use cases of every feature, built once per process and by hand. */
export function featureUseCases(deps: FeatureUseCasesDeps): FeatureUseCases {
  const { store, agents } = deps;
  return {
    plans: planModule({ ...deps, unitOfWork: new SqliteUnitOfWork(store) }),
    plugins: pluginUseCases(deps),
    memory: memoryModule({
      topics: new FsTopicRepository(),
      personalNotes: new ClaudePersonalNotesReader(),
      noteChanges: store.memoryChanges,
      feedback: store.feedback,
      unitOfWork: new SqliteUnitOfWork(store),
      checkAgentExists: agents.exists,
      listAgentListings: agents.listListings,
      findThreadTask: deps.findThreadTask,
      listRecentTasks: deps.listRecentTasks,
      findMessage: messageReadsModule(store).findMessage,
      agentsDir: deps.agentsDir,
    }),
  };
}
