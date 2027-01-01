import { SqliteUnitOfWork } from "../adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { GrantApprovalPort } from "../core/approval/ports/in/grant-approval.port.ts";
import type { ListPendingApprovalsPort } from "../core/approval/ports/in/list-pending-approvals.port.ts";
import type { EntityDeps } from "../core/engine/entity-use-cases.ts";
import type { FeatureToolRepositories } from "../core/engine/tool-call/tool-call-context.ts";
import type { Clock } from "../core/shared/clock.ts";
import type { EventPublisher } from "../core/shared/event.publisher.ts";
import type { IdGenerator } from "../core/shared/id.generator.ts";
import type { ChargeTaskPort } from "../core/task/ports/in/charge-task.port.ts";
import type { CreateTaskPort } from "../core/task/ports/in/create-task.port.ts";
import type { FindTaskChainPort } from "../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../core/task/ports/in/find-thread-task.port.ts";
import type { GetTaskPort } from "../core/task/ports/in/get-task.port.ts";
import type { ListLatestTaskEventsPort } from "../core/task/ports/in/list-latest-task-events.port.ts";
import type { ListRecentTasksPort } from "../core/task/ports/in/list-recent-tasks.port.ts";
import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { RecordTaskEventPort } from "../core/task/ports/in/record-task-event.port.ts";
import { installFeatures } from "../features/adapter-registry.ts";
import { feedbackModule } from "../features/feedback/index.ts";
import type { NoteReviewerGateway } from "../features/feedback/ports/out/note-reviewer.gateway.ts";
import type { ReactionReaderGateway } from "../features/feedback/ports/out/reaction-reader.gateway.ts";
import { ClaudePersonalNotesReader } from "../features/memory/adapters/out/fs/claude-personal-notes.reader.ts";
import { FsTopicRepository } from "../features/memory/adapters/out/fs/fs-topic.repository.ts";
import { memoryModule } from "../features/memory/index.ts";
import { planModule } from "../features/plans/index.ts";
import type { FeatureUseCases } from "../features/types.ts";
import { FEATURES } from "./feature-list.ts";
import { messageReadsModule } from "./message.module.ts";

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
  recordTaskEvent: RecordTaskEventPort;
  getTask: GetTaskPort;
  createTask: CreateTaskPort;
  chargeTask: ChargeTaskPort;
  listLatestTaskEvents: ListLatestTaskEventsPort;
  listPendingApprovals: ListPendingApprovalsPort;
  grantApproval: GrantApprovalPort;
  /** Only a started server gives these two: they reach the `claude` command. */
  reactionReader?: ReactionReaderGateway | undefined;
  noteReviewer?: NoteReviewerGateway | undefined;
};

/** The use cases of every feature, built once per process and by hand. */
export function featureUseCases(deps: FeatureUseCasesDeps): FeatureUseCases {
  const { store, agents } = deps;
  const unitOfWork = new SqliteUnitOfWork(store);
  const memory = memoryModule({
    topics: new FsTopicRepository(),
    personalNotes: new ClaudePersonalNotesReader(),
    noteChanges: store.memoryChanges,
    feedback: store.feedback,
    unitOfWork,
    checkAgentExists: agents.exists,
    listAgentListings: agents.listListings,
    findThreadTask: deps.findThreadTask,
    listRecentTasks: deps.listRecentTasks,
    findMessage: messageReadsModule(store).findMessage,
    agentsDir: deps.agentsDir,
  });
  return {
    plans: planModule(deps),
    memory,
    feedback: feedbackModule({
      ...deps,
      feedback: store.feedback,
      reactionSettings: store.reactionSettings,
      reactionReads: store.reactionReads,
      findAgent: agents.find,
      listAgentSpecs: agents.listSpecs,
      rememberNote: memory.rememberNote,
      forgetNote: memory.forgetNote,
      listScopeTopics: memory.listScopeTopics,
      unitOfWork,
    }),
  };
}
