import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { EntityDeps } from "../core/engine/entity-use-cases.ts";
import type { FeatureToolRepositories } from "../core/engine/tool-call/tool-call-context.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import { FindThreadTaskUseCase } from "../core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { ListRecentTasksUseCase } from "../core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import { installFeatures } from "../features/adapter-registry.ts";
import { ClaudePersonalNotesReader } from "../features/memory/adapters/out/fs/claude-personal-notes.reader.ts";
import { FsTopicRepository } from "../features/memory/adapters/out/fs/fs-topic.repository.ts";
import { bindClaudeNotes } from "../features/memory/app/claude.ts";
import { bindMemoryFiles } from "../features/memory/app/files.ts";
import { memoryModule } from "../features/memory/index.ts";
import type { FeatureUseCases } from "../features/types.ts";
import { FEATURES } from "./feature-list.ts";
import { messageReadsModule } from "./message.module.ts";

/**
 * Installs the features, and binds the feature ports that code reads without a
 * deps object to their adapters (ADR 0142). Each entry calls it once: `main/cli.ts` and `startStack`;
 * calling it again is harmless.
 */
export function wireFeatures(): void {
  installFeatures(FEATURES);
  bindMemoryFiles(new FsTopicRepository());
  // Reads the environment lazily, so a test can point it elsewhere.
  bindClaudeNotes(new ClaudePersonalNotesReader());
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
};

/** The use cases of every feature, built once per process and by hand. */
export function featureUseCases({
  store,
  agents,
  agentsDir,
}: FeatureUseCasesDeps): FeatureUseCases {
  return {
    memory: memoryModule({
      topics: new FsTopicRepository(),
      personalNotes: new ClaudePersonalNotesReader(),
      noteChanges: store.memoryChanges,
      feedback: store.feedback,
      unitOfWork: new SqliteUnitOfWork(store),
      checkAgentExists: agents.exists,
      listAgentListings: agents.listListings,
      findThreadTask: new FindThreadTaskUseCase(store.tasks),
      listRecentTasks: new ListRecentTasksUseCase(store.tasks),
      findMessage: messageReadsModule(store).findMessage,
      agentsDir,
    }),
  };
}
