import type { FindThreadTaskPort } from "../../../src/core/task/ports/in/find-thread-task.port.ts";
import type { MemoryTurn } from "../../../src/features/memory/domain/model/memory-turn.ts";
import type { ClaudeNotes } from "../../../src/features/memory/domain/model/personal-notes.ts";
import type { Topic } from "../../../src/features/memory/domain/model/topic.ts";
import type { PersonalNotesReader } from "../../../src/features/memory/ports/out/personal-notes.reader.ts";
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

export class FakePersonalNotes
  implements Pick<PersonalNotesReader, "notesFor">
{
  readonly asked: string[] = [];
  notesFor(repo: string): ClaudeNotes {
    this.asked.push(repo);
    return claudeNotes;
  }
}
