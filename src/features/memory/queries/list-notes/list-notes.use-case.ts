// One agent's notes as an outside session sees them (ADR 0169): the legacy
// topic, the role ones, then each project's.

import { join } from "node:path";
import { AgentNotFoundError } from "../../../../core/agent/domain/errors/agent-not-found.error.ts";
import type { CheckAgentExistsPort } from "../../../../core/agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../../core/agent/queries/check-agent-exists/check-agent-exists.query.ts";
import type { FindMessagePort } from "../../../../core/message/ports/in/find-message.port.ts";
import { FindMessageQuery } from "../../../../core/message/queries/find-message/find-message.query.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import {
  type FoundNote,
  type LocatedTopic,
  matchesFilter,
  type NoteOrigin,
  noteTag,
  noteViews,
} from "../../domain/model/note-view.ts";
import { memoryDir } from "../../domain/model/topic-name.ts";
import type { ListNotesPort } from "../../ports/in/list-notes.port.ts";
import type { FeedbackOriginReader } from "../../ports/out/feedback-origin.reader.ts";
import type { NoteChangeRepository } from "../../ports/out/note-change.repository.ts";
import type { TopicRepository } from "../../ports/out/topic.repository.ts";
import type { ListNotesQuery } from "./list-notes.query.ts";

export class ListNotesUseCase implements ListNotesPort {
  constructor(
    private readonly topics: Pick<
      TopicRepository,
      "readLegacy" | "listTopics" | "projects" | "digest"
    >,
    private readonly noteChanges: Pick<NoteChangeRepository, "pending">,
    private readonly checkAgentExists: CheckAgentExistsPort,
    /** The message a note's tag names. */
    private readonly findMessage: FindMessagePort,
    /** The feedback a note's tag names; a server may keep none. */
    private readonly feedback: FeedbackOriginReader | undefined,
    private readonly agentsDir: string,
  ) {}

  execute({ memoryRoot, agent, filter }: ListNotesQuery): FoundNote[] {
    const pending = new Map(
      this.noteChanges.pending(agent).map((c) => [c.noteId, c.id]),
    );
    return this.locate(memoryRoot, agent)
      .filter((at) => matchesFilter(at, filter))
      .flatMap((at) =>
        noteViews(at, {
          agent,
          digest: (text) => this.topics.digest(text),
          origins: this.origins(at.topic.notes),
          pending,
        }).map((v) => ({
          note: v.view,
          line: v.note,
          topic: at.topic,
          dir: at.dir,
        })),
      );
  }

  /** Every topic of one agent: legacy, role, then each project folder. */
  private locate(memoryRoot: string, agent: string): LocatedTopic[] {
    // Any other name, such as `../x`, never reaches a path.
    if (!this.checkAgentExists.execute(new CheckAgentExistsQuery(agent))) {
      throw new AgentNotFoundError(`no agent '${agent}'`);
    }
    const memDir = memoryDir(memoryRoot, agent);
    const legacy = this.topics.readLegacy(join(this.agentsDir, agent));
    const dir = join(memDir, "role");
    const role = { scope: "role" as const, project: null, dir };
    return [
      ...(legacy ? [{ ...role, topic: legacy }] : []),
      ...this.topics.listTopics(dir).map((topic) => ({ ...role, topic })),
      ...this.topics.projects(memDir).flatMap(({ key, dir, path }) =>
        this.topics.listTopics(dir).map((topic) => ({
          scope: "project" as const,
          project: { key, path },
          dir,
          topic,
        })),
      ),
    ];
  }

  /** Where the notes' tags say they came from: each one's task and when. */
  private origins(notes: readonly string[]): Map<string, NoteOrigin> {
    const out = new Map<string, NoteOrigin>();
    for (const line of notes) {
      const tag = noteTag(line);
      const origin = tag === null ? null : this.origin(tag);
      if (tag !== null && origin) out.set(tag, origin);
    }
    return out;
  }

  private origin(tag: string): NoteOrigin | null {
    if (tag.startsWith("fb_")) {
      const fb = this.feedback?.get(tag);
      return fb ? { task: fb.taskId, created: fb.createdAt } : null;
    }
    const msg = this.findMessage.execute(new FindMessageQuery(tag));
    return msg ? { task: Task.idOf(msg.thread), created: msg.createdAt } : null;
  }
}
