// Scoped agent memory (ADR 0125) as a feature module (ADR 0128, 0132).
import type { AgentSpec } from "../../core/agent/domain/model/agent-spec.ts";
import type { CheckAgentExistsPort } from "../../core/agent/ports/in/check-agent-exists.port.ts";
import type { ListAgentListingsPort } from "../../core/agent/ports/in/list-agent-listings.port.ts";
import type { FindMessagePort } from "../../core/message/ports/in/find-message.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { FindThreadTaskPort } from "../../core/task/ports/in/find-thread-task.port.ts";
import type { ListRecentTasksPort } from "../../core/task/ports/in/list-recent-tasks.port.ts";
import { defineFeature, type FullFeature } from "../adapter-types.ts";
import type { Fact, FieldSpec } from "../types.ts";
import { MEMORY_CLI } from "./adapters/in/cli/memory.commands.ts";
import { memoryRoutes } from "./adapters/in/http/memory.routes.ts";
import { MEMORY_EXTERNAL } from "./adapters/in/mcp/memory.tools.ts";
import { MEMORY_TOOLS } from "./adapters/in/turn/memory.tools.ts";
import { MEMORY_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { SqliteNoteChangeRepository } from "./adapters/out/sqlite/sqlite-note-change.repository.ts";
import { ConfirmNoteChangeUseCase } from "./commands/confirm-note-change/confirm-note-change.use-case.ts";
import { ForgetNoteUseCase } from "./commands/forget-note/forget-note.use-case.ts";
import { ImportNotesUseCase } from "./commands/import-notes/import-notes.use-case.ts";
import { MoveWorktreeNotesUseCase } from "./commands/move-worktree-notes/move-worktree-notes.use-case.ts";
import { ProposeNoteChangeUseCase } from "./commands/propose-note-change/propose-note-change.use-case.ts";
import { RejectNoteChangeUseCase } from "./commands/reject-note-change/reject-note-change.use-case.ts";
import { RememberNoteUseCase } from "./commands/remember-note/remember-note.use-case.ts";
import { claudeMemory } from "./domain/model/claude-memory.ts";
import type { ConfirmNoteChangePort } from "./ports/in/confirm-note-change.port.ts";
import type { FindNotePort } from "./ports/in/find-note.port.ts";
import type { ForgetNotePort } from "./ports/in/forget-note.port.ts";
import type { GetAgentMemoryPort } from "./ports/in/get-agent-memory.port.ts";
import type { GetMemoryOverviewPort } from "./ports/in/get-memory-overview.port.ts";
import type { GetMemorySectionPort } from "./ports/in/get-memory-section.port.ts";
import type { GetPersonalNotesPort } from "./ports/in/get-personal-notes.port.ts";
import type { ImportNotesPort } from "./ports/in/import-notes.port.ts";
import type { ListNoteChangesPort } from "./ports/in/list-note-changes.port.ts";
import type { ListNotesPort } from "./ports/in/list-notes.port.ts";
import type { ListScopeTopicsPort } from "./ports/in/list-scope-topics.port.ts";
import type { MoveWorktreeNotesPort } from "./ports/in/move-worktree-notes.port.ts";
import type { ProposeNoteChangePort } from "./ports/in/propose-note-change.port.ts";
import type { RecallPersonalNotePort } from "./ports/in/recall-personal-note.port.ts";
import type { RecallTopicPort } from "./ports/in/recall-topic.port.ts";
import type { RejectNoteChangePort } from "./ports/in/reject-note-change.port.ts";
import type { RememberNotePort } from "./ports/in/remember-note.port.ts";
import type { FeedbackOriginReader } from "./ports/out/feedback-origin.reader.ts";
import type { MemoryFolderRepository } from "./ports/out/memory-folder.repository.ts";
import type { NoteChangeRepository } from "./ports/out/note-change.repository.ts";
import type { PersonalNotesReader } from "./ports/out/personal-notes.reader.ts";
import type { ProjectRepoReader } from "./ports/out/project-repo.reader.ts";
import type { TopicRepository } from "./ports/out/topic.repository.ts";
import { FindNoteUseCase } from "./queries/find-note/find-note.use-case.ts";
import { GetAgentMemoryQuery } from "./queries/get-agent-memory/get-agent-memory.query.ts";
import { GetAgentMemoryUseCase } from "./queries/get-agent-memory/get-agent-memory.use-case.ts";
import { GetMemoryOverviewUseCase } from "./queries/get-memory-overview/get-memory-overview.use-case.ts";
import { GetMemorySectionQuery } from "./queries/get-memory-section/get-memory-section.query.ts";
import { GetMemorySectionUseCase } from "./queries/get-memory-section/get-memory-section.use-case.ts";
import { GetPersonalNotesUseCase } from "./queries/get-personal-notes/get-personal-notes.use-case.ts";
import { ListNoteChangesUseCase } from "./queries/list-note-changes/list-note-changes.use-case.ts";
import { ListNotesUseCase } from "./queries/list-notes/list-notes.use-case.ts";
import { ListScopeTopicsUseCase } from "./queries/list-scope-topics/list-scope-topics.use-case.ts";
import { RecallPersonalNoteUseCase } from "./queries/recall-personal-note/recall-personal-note.use-case.ts";
import { RecallTopicUseCase } from "./queries/recall-topic/recall-topic.use-case.ts";

/** What memory offers its entry points and the other features. */
export type MemoryUseCases = {
  rememberNote: RememberNotePort;
  forgetNote: ForgetNotePort;
  recallTopic: RecallTopicPort;
  recallPersonalNote: RecallPersonalNotePort;
  listNotes: ListNotesPort;
  findNote: FindNotePort;
  listNoteChanges: ListNoteChangesPort;
  proposeNoteChange: ProposeNoteChangePort;
  confirmNoteChange: ConfirmNoteChangePort;
  rejectNoteChange: RejectNoteChangePort;
  importNotes: ImportNotesPort;
  moveWorktreeNotes: MoveWorktreeNotesPort;
  getMemoryOverview: GetMemoryOverviewPort;
  getAgentMemory: GetAgentMemoryPort;
  getPersonalNotes: GetPersonalNotesPort;
  listScopeTopics: ListScopeTopicsPort;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    memory: MemoryUseCases;
  }
}

export type MemoryModuleDeps = {
  topics: TopicRepository;
  personalNotes: PersonalNotesReader;
  /** Which repo a turn's workspace keeps its notes under. */
  projectRepos: ProjectRepoReader;
  /** The memory folders, as a move between them needs them. */
  folders: MemoryFolderRepository;
  noteChanges: NoteChangeRepository;
  /** The feedback a note's tag names; a server may keep none. */
  feedback: FeedbackOriginReader | undefined;
  unitOfWork: UnitOfWork;
  checkAgentExists: CheckAgentExistsPort;
  listAgentListings: ListAgentListingsPort;
  findThreadTask: FindThreadTaskPort;
  listRecentTasks: ListRecentTasksPort;
  findMessage: FindMessagePort;
  /** The `agents/` folder. */
  agentsDir: string;
  /** The one of `memoryReads`. */
  getAgentMemory: GetAgentMemoryPort;
  /** The ids of proposed changes. */
  ids: IdGenerator;
  /** The time of a write, a proposal and a decision. */
  clock: Clock;
};

/** Memory's use cases, built once per process. */
export function memoryModule({
  topics,
  personalNotes,
  projectRepos,
  folders,
  noteChanges,
  feedback,
  unitOfWork,
  checkAgentExists,
  listAgentListings,
  findThreadTask,
  listRecentTasks,
  findMessage,
  agentsDir,
  getAgentMemory,
  ids,
  clock,
}: MemoryModuleDeps): MemoryUseCases {
  const listNotes = new ListNotesUseCase(
    topics,
    noteChanges,
    checkAgentExists,
    findMessage,
    feedback,
    agentsDir,
  );
  const findNote = new FindNoteUseCase(listNotes);
  return {
    rememberNote: new RememberNoteUseCase(topics, findThreadTask, clock),
    forgetNote: new ForgetNoteUseCase(topics, findThreadTask, clock),
    recallTopic: new RecallTopicUseCase(topics, findThreadTask),
    recallPersonalNote: new RecallPersonalNoteUseCase(
      personalNotes,
      findThreadTask,
      projectRepos,
    ),
    listNotes,
    findNote,
    listNoteChanges: new ListNoteChangesUseCase(noteChanges),
    proposeNoteChange: new ProposeNoteChangeUseCase(
      noteChanges,
      findNote,
      ids,
      clock,
    ),
    confirmNoteChange: new ConfirmNoteChangeUseCase(
      unitOfWork,
      noteChanges,
      topics,
      findNote,
      clock,
    ),
    rejectNoteChange: new RejectNoteChangeUseCase(
      unitOfWork,
      noteChanges,
      clock,
    ),
    importNotes: new ImportNotesUseCase(
      topics,
      listAgentListings,
      listRecentTasks,
      clock,
    ),
    moveWorktreeNotes: new MoveWorktreeNotesUseCase(
      topics,
      folders,
      projectRepos,
      clock,
    ),
    getMemoryOverview: new GetMemoryOverviewUseCase(
      getAgentMemory,
      personalNotes,
      listAgentListings,
      listRecentTasks,
      projectRepos,
    ),
    getAgentMemory,
    getPersonalNotes: new GetPersonalNotesUseCase(personalNotes),
    listScopeTopics: new ListScopeTopicsUseCase(topics),
  };
}

/** `claude_memory: read` shows the human's Claude Code notes for the turn's project (ADR 0151). */
const CLAUDE_MEMORY: FieldSpec = {
  key: "claude_memory",
  type: "string",
  specKey: "claudeMemory",
};

/** `claude_memory(Agent, read)` for an agent with the key set to `read`. */
const claudeMemoryFacts = (spec: AgentSpec): Fact[] =>
  claudeMemory(spec)
    ? [{ name: "claude_memory", args: [spec.id, "read"] }]
    : [];

/** The reads behind `context` and `agentView`, built once by `main`. */
export type MemoryReads = {
  getAgentMemory: GetAgentMemoryPort;
  getMemorySection: GetMemorySectionPort;
};

export function memoryReads({
  topics,
  personalNotes,
  projectRepos,
}: {
  topics: TopicRepository;
  personalNotes: PersonalNotesReader;
  projectRepos: ProjectRepoReader;
}): MemoryReads {
  return {
    getAgentMemory: new GetAgentMemoryUseCase(topics),
    getMemorySection: new GetMemorySectionUseCase(
      topics,
      personalNotes,
      projectRepos,
    ),
  };
}

/** The feature's slots. */
export function memoryFeature({
  getAgentMemory,
  getMemorySection,
}: MemoryReads): FullFeature {
  return defineFeature({
    id: "memory",
    // No turn has no store, so no thread and no project.
    context: (spec, { store, thread, memoryRoot }) =>
      getMemorySection.execute(
        new GetMemorySectionQuery(
          spec,
          store && thread !== null
            ? { task: store.tasks.ofThread(thread) }
            : null,
          memoryRoot,
        ),
      ),
    memorySection: true,
    tools: MEMORY_TOOLS,
    frontmatter: [CLAUDE_MEMORY],
    facts: claudeMemoryFacts,
    factNames: ["claude_memory"],
    routes: memoryRoutes,
    cli: [MEMORY_CLI],
    // Outside sessions list and read notes and propose changes (ADR 0169).
    external: MEMORY_EXTERNAL,
    migrations: [MEMORY_MIGRATION],
    stores: (db) => ({ memoryChanges: new SqliteNoteChangeRepository(db) }),
    // Role and every project's topics (ADR 0125).
    agentView: (agent) => ({
      memory: getAgentMemory.execute(
        new GetAgentMemoryQuery(agent.memoryRoot, agent.id, agent.dir),
      ),
    }),
  });
}
