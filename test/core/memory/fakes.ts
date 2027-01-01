import { createHash } from "node:crypto";
import { AgentListing } from "../../../src/core/agent/domain/model/agent-listing.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import type { FindThreadTaskPort } from "../../../src/core/task/ports/in/find-thread-task.port.ts";
import type { MemoryTurn } from "../../../src/features/memory/domain/model/memory-turn.ts";
import type {
  ChangeStatus,
  MemoryChange,
  NewMemoryChange,
} from "../../../src/features/memory/domain/model/note-change.ts";
import type { ClaudeNotes } from "../../../src/features/memory/domain/model/personal-notes.ts";
import type {
  ProjectFolder,
  Topic,
} from "../../../src/features/memory/domain/model/topic.ts";
import type { NoteChangeRepository } from "../../../src/features/memory/ports/out/note-change.repository.ts";
import type { PersonalNotesReader } from "../../../src/features/memory/ports/out/personal-notes.reader.ts";
import type { ProjectRepoReader } from "../../../src/features/memory/ports/out/project-repo.reader.ts";
import type { TopicRepository } from "../../../src/features/memory/ports/out/topic.repository.ts";

export const ROLE = "/mem/a1/role";
export const PROJECT = "/mem/a1/project";

export const turn: MemoryTurn = {
  agent: { id: "a1", workspace: "/repo" },
  thread: "th",
  memoryRoot: "/mem",
};
export const noProject: MemoryTurn = { ...turn, agent: { id: "a1" } };

export const noTask: FindThreadTaskPort = { execute: () => null };

export const spec = (
  id: string,
  extra: Partial<AgentSpec> = {},
): AgentSpec => ({
  id,
  name: id,
  route: "provider",
  runner: "native",
  canMessage: [],
  bash: [],
  web: false,
  systemPrompt: "",
  featureContext: "",
  dir: `/agents/${id}`,
  ...extra,
});

export const listing = (id: string, pluginId?: string): AgentListing =>
  AgentListing.of(
    { id, dir: `/agents/${id}`, memoryRoot: "/mem", pluginId },
    { spec: spec(id, { workspace: "/repo" }) },
  );

export const topic = (name: string, notes: string[] = []): Topic => ({
  name,
  description: `about ${name}`,
  always: false,
  modified: null,
  notes,
});

export class FakeTopics
  implements
    Pick<
      TopicRepository,
      "readTopic" | "writeTopic" | "listTopics" | "scopeDir"
    >
{
  readonly written: { dir: string; topic: Topic }[] = [];
  readonly created: string[] = [];
  private readonly stored = new Map<string, Topic>();

  put(dir: string, t: Topic): void {
    this.stored.set(`${dir}/${t.name}`, t);
  }
  readonly legacy = new Map<string, Topic>();
  readonly folders: ProjectFolder[] = [];
  readLegacy(agentDir: string): Topic | null {
    return this.legacy.get(agentDir) ?? null;
  }
  projects(): ProjectFolder[] {
    return this.folders;
  }
  digest(text: string): string {
    return createHash("sha256").update(text).digest("hex");
  }
  readTopic(dir: string, name: string): Topic | null {
    const t = this.stored.get(`${dir}/${name}`);
    return t ? { ...t, notes: [...t.notes] } : null;
  }
  listTopics(dir: string | null): Topic[] {
    return [...this.stored]
      .filter(([key, t]) => key === `${dir}/${t.name}`)
      .map(([, t]) => t);
  }
  writeTopic(dir: string, t: Topic): void {
    this.written.push({ dir, topic: t });
    this.put(dir, t);
  }
  scopeDir(
    agentMemDir: string,
    repo: string | null,
    scope: "role" | "project",
    create?: boolean,
  ): string | null {
    if (scope === "project" && repo === null) return null;
    const dir = `${agentMemDir}/${scope}`;
    if (create && scope === "project") this.created.push(dir);
    return dir;
  }
}

/** 2027-01-01, for a use case that stamps what it writes. */
export const clock = { now: () => Date.UTC(2027, 0, 1) };
export const ids = { shortId: () => "abc123" };
/** What a proposal made straight on the repository needs besides its note. */
export const stamp = { id: "c1", proposedAt: "2027-01-01T00:00:00.000Z" };

export class FakeNoteChanges implements NoteChangeRepository {
  readonly stored: MemoryChange[] = [];

  propose(c: NewMemoryChange): MemoryChange {
    const change: MemoryChange = {
      ...c,
      status: "pending",
      decidedBy: null,
      decidedAt: null,
      reason: null,
    };
    this.stored.push(change);
    return change;
  }
  get(id: string): MemoryChange | null {
    return this.stored.find((c) => c.id === id) ?? null;
  }
  pending(agent?: string): MemoryChange[] {
    return this.all(agent)
      .reverse()
      .filter((c) => c.status === "pending");
  }
  all(agent?: string): MemoryChange[] {
    return this.stored
      .filter((c) => agent === undefined || c.agent === agent)
      .reverse();
  }
  decide(
    id: string,
    status: Exclude<ChangeStatus, "pending">,
    by: string,
    at: string,
    reason?: string,
  ): MemoryChange {
    const change = this.get(id);
    if (!change) throw new Error(`no change ${id}`);
    return Object.assign(change, {
      status,
      decidedBy: by,
      decidedAt: at,
      reason: reason ?? null,
    });
  }
}

export class FakeUnitOfWork implements UnitOfWork {
  readonly outcomes: ("returned" | "threw")[] = [];
  run<T>(work: () => T): T {
    try {
      const out = work();
      this.outcomes.push("returned");
      return out;
    } catch (error) {
      this.outcomes.push("threw");
      throw error;
    }
  }
}

export const claudeNotes: ClaudeNotes = {
  project: "/repo",
  dir: "/claude/repo",
  exists: true,
  index: [],
  notes: [
    {
      file: "style.md",
      name: "style",
      description: "how to write",
      type: "feedback",
      body: "short",
      modified: null,
    },
  ],
};

/** No workspace is a worktree: each one is its own repo. */
export class FakeProjectRepos implements ProjectRepoReader {
  projectRepo(workspace: string): string {
    return workspace;
  }
  isRepo(): boolean {
    return false;
  }
}

export class FakePersonalNotes
  implements Pick<PersonalNotesReader, "notesFor">
{
  readonly asked: string[] = [];
  notesFor(repo: string): ClaudeNotes {
    this.asked.push(repo);
    return claudeNotes;
  }
}
