// Notes of any agent as an outside session sees them (ADR 0169): a stable id per
// note, what its msg tag names and how a list is filtered.
import { type MemoryScope, noteText, type Topic } from "./topic.ts";

export type NoteView = {
  id: string;
  agent: string;
  scope: MemoryScope;
  project: { key: string; path: string | null } | null;
  topic: string;
  text: string;
  origin_task: string | null;
  created: string | null;
  topic_modified: string | null;
  read_only: boolean;
  pending_change: string | null;
};

export type NoteFilter = {
  scope?: MemoryScope;
  project?: string;
  topic?: string;
};

/** A note found by id, with what a write needs. */
export type FoundNote = {
  note: NoteView;
  /** The note's line in the topic file, msg tag kept. */
  line: string;
  topic: Topic;
  /** The scope folder holding the topic file. */
  dir: string;
};

/** A topic and where it is. */
export type LocatedTopic = {
  scope: MemoryScope;
  project: { key: string; path: string | null } | null;
  dir: string;
  topic: Topic;
};

/** Where a note came from: its task and when. */
export type NoteOrigin = { task: string | null; created: string | null };

/** `n_` and 12 hex of a hash of where the note is and what it says: the same text gives the same id, an edit a new one. */
export function noteId(
  digest: (text: string) => string,
  agent: string,
  scope: MemoryScope,
  projectKey: string | null,
  topic: string,
  text: string,
): string {
  const hash = digest([agent, scope, projectKey ?? "", topic, text].join("\0"));
  return `n_${hash.slice(0, 12)}`;
}

/** The id in a note's msg tag (a message's or a feedback's), or null. */
export const noteTag = (line: string): string | null =>
  /<!-- msg:([^>]*?)\s*-->\s*$/.exec(line)?.[1] || null;

export const matchesFilter = (at: LocatedTopic, filter: NoteFilter): boolean =>
  (filter.scope === undefined || at.scope === filter.scope) &&
  (filter.project === undefined || at.project?.key === filter.project) &&
  (filter.topic === undefined || at.topic.name === filter.topic);

/** The notes of one topic, each with its stored line. */
export function noteViews(
  at: LocatedTopic,
  of: {
    agent: string;
    digest: (text: string) => string;
    /** By the id in a note's msg tag (`noteTag`): where it came from. */
    origins: ReadonlyMap<string, NoteOrigin>;
    /** Note id to the id of its pending change. */
    pending: ReadonlyMap<string, string>;
  },
): { view: NoteView; note: string }[] {
  const { scope, project, topic } = at;
  return topic.notes.map((note) => {
    const text = noteText(note);
    const key = project?.key ?? null;
    const id = noteId(of.digest, of.agent, scope, key, topic.name, text);
    const tag = noteTag(note);
    const from = (tag && of.origins.get(tag)) || { task: null, created: null };
    return {
      note,
      view: {
        id,
        agent: of.agent,
        scope,
        project,
        topic: topic.name,
        text,
        origin_task: from.task,
        created: from.created,
        topic_modified: topic.modified,
        read_only: topic.readOnly === true,
        pending_change: of.pending.get(id) ?? null,
      },
    };
  });
}
