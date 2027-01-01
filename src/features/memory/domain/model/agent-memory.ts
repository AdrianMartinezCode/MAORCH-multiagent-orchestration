// One agent's memory in every scope, as the CLI and the API show it (ADR 0125).
import { noteText, type Topic } from "./topic.ts";

export type MemoryTopicView = {
  name: string;
  description: string;
  always: boolean;
  modified: string | null;
  readOnly: boolean;
  /** Msg tags stripped. */
  notes: string[];
};

export type MemoryView = {
  /** The agent's memory folder, for the empty state. */
  dir: string;
  role: MemoryTopicView[];
  projects: { key: string; path: string | null; topics: MemoryTopicView[] }[];
};

const topicView = (t: Topic): MemoryTopicView => ({
  name: t.name,
  description: t.description,
  always: t.always,
  modified: t.modified,
  readOnly: t.readOnly === true,
  notes: t.notes.map(noteText),
});

/** The legacy topic leads the role ones; a project with no topics is left out. */
export function agentMemory(read: {
  dir: string;
  legacy: Topic | null;
  role: Topic[];
  projects: { key: string; path: string | null; topics: Topic[] }[];
}): MemoryView {
  return {
    dir: read.dir,
    role: [...(read.legacy ? [read.legacy] : []), ...read.role].map(topicView),
    projects: read.projects.flatMap(({ key, path, topics }) =>
      topics.length > 0 ? [{ key, path, topics: topics.map(topicView) }] : [],
    ),
  };
}
