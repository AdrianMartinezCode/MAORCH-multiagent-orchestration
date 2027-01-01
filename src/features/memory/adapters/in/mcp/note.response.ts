// A note as `list_memory` and `read_memory` show it (ADR 0169).
import type { NoteView } from "../../../domain/model/note-view.ts";

export type NoteResponse = {
  id: string;
  agent: string;
  scope: NoteView["scope"];
  project: NoteView["project"];
  topic: string;
  text: string;
  origin_task: string | null;
  created: string | null;
  topic_modified: string | null;
  read_only: boolean;
  pending_change: string | null;
};

/** The keys in the order the tools have always shown them. */
export const noteResponse = (note: NoteView): NoteResponse => ({
  id: note.id,
  agent: note.agent,
  scope: note.scope,
  project: note.project,
  topic: note.topic,
  text: note.text,
  origin_task: note.originTask,
  created: note.created,
  topic_modified: note.topicModified,
  read_only: note.readOnly,
  pending_change: note.pendingChange,
});
