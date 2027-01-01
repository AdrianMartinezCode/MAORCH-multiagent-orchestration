// Memory as the tests reach it: the real adapters, domain rules, use cases and
// entry points, each under a short name.

import { basename, dirname, join } from "node:path";
import { SqliteUnitOfWork } from "../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import type { AgentUseCases } from "../../src/core/engine/entity-use-cases.ts";
import type { ChainContext } from "../../src/core/engine/tool-call/interceptor.ts";
import type { FeatureToolRepositories } from "../../src/core/engine/tool-call/tool-call-context.ts";
import { FindMessageUseCase } from "../../src/core/message/queries/find-message/find-message.use-case.ts";
import { workspaceOf } from "../../src/core/task/domain/model/task-workspace.ts";
import { FindThreadTaskUseCase } from "../../src/core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { ListRecentTasksUseCase } from "../../src/core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import {
  MEMORY_TOOLS,
  type MemoryAction,
} from "../../src/features/memory/adapters/in/turn/memory.tools.ts";
import { ClaudePersonalNotesReader } from "../../src/features/memory/adapters/out/fs/claude-personal-notes.reader.ts";
import { FsMemoryFolderRepository } from "../../src/features/memory/adapters/out/fs/fs-memory-folder.repository.ts";
import { FsTopicRepository } from "../../src/features/memory/adapters/out/fs/fs-topic.repository.ts";
import { GitProjectRepoReader } from "../../src/features/memory/adapters/out/git/git-project-repo.reader.ts";
import { ConfirmNoteChangeCommand } from "../../src/features/memory/commands/confirm-note-change/confirm-note-change.command.ts";
import { ForgetNoteUseCase } from "../../src/features/memory/commands/forget-note/forget-note.use-case.ts";
import { ImportNotesCommand } from "../../src/features/memory/commands/import-notes/import-notes.command.ts";
import { ImportNotesUseCase } from "../../src/features/memory/commands/import-notes/import-notes.use-case.ts";
import { ProposeNoteChangeCommand } from "../../src/features/memory/commands/propose-note-change/propose-note-change.command.ts";
import { RejectNoteChangeCommand } from "../../src/features/memory/commands/reject-note-change/reject-note-change.command.ts";
import { RememberNoteUseCase } from "../../src/features/memory/commands/remember-note/remember-note.use-case.ts";
import {
  knownRepos,
  planImport as planOf,
  repoKeys,
} from "../../src/features/memory/domain/model/memory-import.ts";
import type { MemoryOverview } from "../../src/features/memory/domain/model/memory-overview.ts";
import { renderMemory as render } from "../../src/features/memory/domain/model/memory-section.ts";
import { noteId as noteIdOf } from "../../src/features/memory/domain/model/note-view.ts";
import type {
  MemoryScope,
  Topic,
} from "../../src/features/memory/domain/model/topic.ts";
import { memoryDir } from "../../src/features/memory/domain/model/topic-name.ts";
import {
  memoryFeature,
  memoryModule,
  memoryReads,
} from "../../src/features/memory/index.ts";
import { GetAgentMemoryQuery } from "../../src/features/memory/queries/get-agent-memory/get-agent-memory.query.ts";
import { GetAgentMemoryUseCase } from "../../src/features/memory/queries/get-agent-memory/get-agent-memory.use-case.ts";
import { GetMemoryOverviewQuery } from "../../src/features/memory/queries/get-memory-overview/get-memory-overview.query.ts";
import { GetMemoryOverviewUseCase } from "../../src/features/memory/queries/get-memory-overview/get-memory-overview.use-case.ts";
import { RecallPersonalNoteUseCase } from "../../src/features/memory/queries/recall-personal-note/recall-personal-note.use-case.ts";
import { RecallTopicUseCase } from "../../src/features/memory/queries/recall-topic/recall-topic.use-case.ts";
import type { TurnContext } from "../../src/features/types.ts";
import type { Repositories } from "../../src/ports/store/store.ts";

const projectRepos = new GitProjectRepoReader();
const topics = new FsTopicRepository(projectRepos);
// Reads CLAUDE_CONFIG_DIR on each call: a test points it elsewhere.
const personalNotes = new ClaudePersonalNotesReader();
const reads = memoryReads({ topics, personalNotes, projectRepos });
const feature = memoryFeature(reads);

import { systemClock } from "../../src/adapters/out/system/clock.ts";
import { systemIds } from "../../src/adapters/out/system/ids.ts";

export const readTopic = (dir: string, name: string) =>
  topics.readTopic(dir, name);
export const writeTopic = (dir: string, topic: Topic, at = new Date()) =>
  topics.writeTopic(dir, topic, at);
export const projectKey = (
  agentMemDir: string,
  repo: string,
  opts?: { create?: boolean },
) => topics.projectKey(agentMemDir, repo, opts);

export const noteId = (
  agent: string,
  scope: MemoryScope,
  project: string | null,
  topic: string,
  text: string,
) => noteIdOf((t) => topics.digest(t), agent, scope, project, topic, text);

export const projectOf = (
  store: Pick<Repositories, "tasks">,
  spec: Pick<AgentSpec, "id" | "workspace">,
  thread: string,
) => workspaceOf(store.tasks.ofThread(thread), spec)?.repo ?? null;

export type MemoryToolContext = {
  spec: Pick<AgentSpec, "id" | "workspace">;
  store: Pick<Repositories, "tasks">;
  thread: string;
  tag?: string;
  memoryRoot: string;
};

/** One remember, recall or forget through the tool of a turn. */
export function runMemoryTool(
  action: MemoryAction,
  { spec, store, thread, tag, memoryRoot }: MemoryToolContext,
): string {
  const findThreadTask = new FindThreadTaskUseCase(store.tasks);
  const ctx = {
    spec,
    trigger: { thread, id: tag },
    agent: { memoryRoot },
    features: {
      memory: {
        rememberNote: new RememberNoteUseCase(
          topics,
          findThreadTask,
          systemClock,
        ),
        forgetNote: new ForgetNoteUseCase(topics, findThreadTask, systemClock),
        recallTopic: new RecallTopicUseCase(topics, findThreadTask),
        recallPersonalNote: new RecallPersonalNoteUseCase(
          personalNotes,
          findThreadTask,
          projectRepos,
        ),
      },
    },
  } as unknown as ChainContext;
  const tool = MEMORY_TOOLS.find((t) => t.name === action.kind);
  if (!tool) throw new Error(`no memory tool '${action.kind}'`);
  return tool.execute(action as never, ctx, {} as never, {});
}

/** `recall(claude)` of a turn whose project is `repo`. */
export const recallClaude = (repo: string, topic: string) =>
  runMemoryTool(
    { kind: "recall", scope: "claude", topic },
    {
      spec: { id: "coder", workspace: repo },
      store: { tasks: { ofThread: () => null } as never },
      thread: "t-main",
      memoryRoot: "",
    },
  );

export const memoryContext = (spec: AgentSpec, turn: TurnContext) =>
  feature.context?.(spec, turn) ?? "";
export const claudeMemoryFacts = (spec: AgentSpec) =>
  feature.facts?.(spec) ?? [];

/** The section's text for one agent's folder, without the turn around it. */
export function renderMemory(
  agentMemDir: string,
  agentDir: string,
  repo: string | null,
): string {
  return render({
    legacy: topics.readLegacy(agentDir),
    role: topics.listTopics(topics.scopeDir(agentMemDir, null, "role")),
    project:
      repo === null
        ? null
        : {
            key: topics.projectKey(agentMemDir, repo),
            repo,
            topics: topics.listTopics(
              topics.scopeDir(agentMemDir, repo, "project"),
            ),
          },
  });
}

export const memoryView = (agentMemDir: string, agentDir: string) =>
  new GetAgentMemoryUseCase(topics).execute(
    new GetAgentMemoryQuery(
      dirname(agentMemDir),
      basename(agentMemDir),
      agentDir,
    ),
  );

/** The overview for these agents, with the tasks' workspaces in `repos`. */
export function memoryOverview({
  root,
  agents,
  repos,
}: {
  root: string;
  agents: { id: string; dir: string }[];
  repos: string[];
}): MemoryOverview {
  return new GetMemoryOverviewUseCase(
    new GetAgentMemoryUseCase(topics),
    personalNotes,
    { execute: () => agents as never },
    { execute: () => repos.map((workspace) => ({ workspace })) as never },
    projectRepos,
  ).execute(new GetMemoryOverviewQuery(root));
}

export const knownKeys = (
  store: Pick<Repositories, "tasks">,
  specs: AgentSpec[],
) =>
  repoKeys(
    knownRepos(
      store.tasks.list({ limit: 1_000_000 }),
      specs.map((spec) => ({ id: spec.id, dir: "", memoryRoot: "", spec })),
    ),
  );

export function planImport(agentDir: string, keys: Map<string, string>) {
  const legacy = topics.readLegacy(agentDir);
  return legacy
    ? planOf(join(agentDir, "memory", "MEMORY.md"), legacy.notes, keys)
    : null;
}

/** `memory import` for the one agent whose notes are in `agentMemDir`. */
export function applyImport(
  agentMemDir: string,
  agentDir: string,
  store: Pick<Repositories, "tasks">,
  repository: FsTopicRepository = topics,
) {
  const id = basename(agentMemDir);
  return new ImportNotesUseCase(
    repository,
    { execute: () => [{ id, dir: agentDir }] as never },
    new ListRecentTasksUseCase(store.tasks),
    systemClock,
  ).execute(new ImportNotesCommand(dirname(agentMemDir), { dryRun: false }));
}

export type NotesCtx = {
  store: FeatureToolRepositories;
  memoryRoot: string;
  agents: AgentUseCases;
  agentsDir: string;
};

const modules = ({ store, agents, agentsDir }: NotesCtx) =>
  memoryModule({
    topics,
    personalNotes,
    projectRepos,
    folders: new FsMemoryFolderRepository(),
    noteChanges: store.memoryChanges,
    feedback: store.feedback,
    unitOfWork: new SqliteUnitOfWork(store),
    checkAgentExists: agents.exists,
    listAgentListings: agents.listListings,
    findThreadTask: new FindThreadTaskUseCase(store.tasks),
    listRecentTasks: new ListRecentTasksUseCase(store.tasks),
    findMessage: new FindMessageUseCase(store),
    agentsDir,
    getAgentMemory: reads.getAgentMemory,
    ids: systemIds,
    clock: systemClock,
  });

export const proposeChange = (
  ctx: NotesCtx,
  caller: string,
  input: { agent: string; noteId: string } & (
    | { op: "delete" }
    | { op: "edit"; text: string }
  ),
) =>
  modules(ctx).proposeNoteChange.execute(
    new ProposeNoteChangeCommand(
      ctx.memoryRoot,
      caller,
      input.agent,
      input.noteId,
      input.op === "edit" ? { op: "edit", text: input.text } : { op: "delete" },
    ),
  );
export const confirmChange = (ctx: NotesCtx, id: string) =>
  modules(ctx).confirmNoteChange.execute(
    new ConfirmNoteChangeCommand(ctx.memoryRoot, id),
  );
export const rejectChange = (ctx: NotesCtx, id: string, reason?: string) =>
  modules(ctx).rejectNoteChange.execute(
    new RejectNoteChangeCommand(id, reason),
  );

export { memoryDir };
