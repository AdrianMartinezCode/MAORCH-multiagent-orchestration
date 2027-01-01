// Topic files of agent memory (ADR 0125): frontmatter with `description`,
// `load: always` and `modified`, then one `- note <!-- msg:id -->` per line.
// The disk access is behind the `TopicRepository` port; the note rules are in
// `domain/model/topic.ts`, and the functions here are the calls the feature
// code makes.

import {
  noteText,
  type Topic,
  addNote as withNote,
  removeNote as withoutNote,
} from "../domain/model/topic.ts";
import type { TopicRepository } from "../ports/out/topic.repository.ts";

export { matchingNotes } from "../domain/model/topic.ts";
export type { Topic };
export { noteText };

let current: TopicRepository | undefined;

/** Binds the disk access; `main/` calls it once with the file adapter. */
export function bindMemoryFiles(files: TopicRepository): void {
  current = files;
}

/** The bound disk access; throws when `main/` has not wired it. */
export function memoryFiles(): TopicRepository {
  if (!current) {
    throw new Error("memory files are not wired: call wireFeatures() first");
  }
  return current;
}

/** One topic file, or null when it does not exist. */
export const readTopic = (dir: string, name: string): Topic | null =>
  memoryFiles().readTopic(dir, name);

/** Every topic in a scope folder, sorted by name; a broken file is left out. */
export const listTopics = (dir: string | null): Topic[] =>
  memoryFiles().listTopics(dir);

/** Writes a topic and sets `modified`; with no notes left the file is deleted. */
export const writeTopic = (dir: string, topic: Topic, now?: Date): void =>
  memoryFiles().writeTopic(dir, topic, now);

/** `agents/<id>/memory/MEMORY.md` as the read-only, always-loaded `legacy` topic. */
export const readLegacy = (agentDir: string): Topic | null =>
  memoryFiles().readLegacy(agentDir);

/** Adds a note unless one with the same text is there; false when it was. */
export function addNote(topic: Topic, note: string, tag?: string): boolean {
  const next = withNote(topic, note, tag);
  const added = next !== topic;
  topic.notes = next.notes;
  return added;
}

/** The notes whose text contains `part`; removes the one when only one does. */
export function removeNote(topic: Topic, part: string): string[] {
  const { topic: next, hits } = withoutNote(topic, part);
  topic.notes = next.notes;
  return hits;
}
