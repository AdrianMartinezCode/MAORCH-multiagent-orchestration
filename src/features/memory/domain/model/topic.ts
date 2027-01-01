// An agent's notes on one topic (ADR 0125).
import { NoProjectError } from "../errors/no-project.error.ts";

export type Topic = {
  readonly name: string;
  readonly description: string;
  readonly always: boolean;
  /** ISO time of the last write, or null when unknown. */
  readonly modified: string | null;
  /** Note lines without the leading `- `, msg tags kept. */
  readonly notes: readonly string[];
  readonly readOnly?: boolean;
};

/** Role notes hold in any project; project notes in one repo only (ADR 0125). */
export type MemoryScope = "role" | "project";

/** One project folder of an agent's memory. */
export type ProjectFolder = {
  readonly key: string;
  readonly dir: string;
  /** The repo path in the folder's `.path`, or null. */
  readonly path: string | null;
};

const TAG = /\s*<!-- msg:[^>]*-->\s*$/;

/**
 * Whether this absolute path is an eval trial's throwaway folder (ADR 0162), by
 * the path `rules/features/tasks.pl` knows it by (ADR 0218). Asked of a linked
 * worktree's main repo, it says that the repo has no project memory. Asked of
 * the workspace itself, that its notes are not to be changed: a trial that
 * replays a real repo only reads them.
 */
export const keepsNoProject = (repo: string) =>
  repo.includes("/evals/workspaces/");

/** The scope folder; a project scope with no project has none. */
export function requiredDir(dir: string | null): string {
  if (dir === null) throw new NoProjectError();
  return dir;
}

/** A note without its msg tag. */
export const noteText = (note: string) => note.replace(TAG, "").trim();

/**
 * Every non-empty line of the old MEMORY.md, headings and prose included,
 * with a leading `- ` or `* ` bullet dropped, so an import loses nothing.
 */
export const legacyLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .map((l) => l.replace(/^[-*]\s+/, ""));

/** The topic with the note; the same topic when one with that text is there. */
export function addNote(topic: Topic, note: string, tag?: string): Topic {
  const text = noteText(note);
  if (topic.notes.some((n) => noteText(n) === text)) return topic;
  const line = tag ? `${text} <!-- msg:${tag} -->` : text;
  return { ...topic, notes: [...topic.notes, line] };
}

/**
 * The notes `part` names, as they are stored: the first whose whole text it is,
 * else every one whose text contains it.
 */
export function matchingNotes(topic: Topic, part: string): string[] {
  const exact = topic.notes.find((n) => noteText(n) === noteText(part));
  return exact === undefined
    ? topic.notes.filter((n) => noteText(n).includes(part))
    : [exact];
}

/**
 * The texts of the notes `part` names, and the topic without the note when only
 * one does; the same topic otherwise.
 */
export function removeNote(
  topic: Topic,
  part: string,
): { topic: Topic; hits: string[] } {
  const hits = matchingNotes(topic, part);
  const [hit] = hits;
  return {
    // By place, not by value: an identical copy of the note stays.
    topic:
      hits.length === 1 && hit !== undefined
        ? {
            ...topic,
            notes: topic.notes.toSpliced(topic.notes.indexOf(hit), 1),
          }
        : topic,
    hits: hits.map(noteText),
  };
}

/**
 * The topic with that stored line given a new text, its msg tag kept, or
 * without it when `text` is null. Null when another note already says `text`.
 */
export function rewriteNote(
  topic: Topic,
  line: string,
  text: string | null,
): Topic | null {
  const at = topic.notes.indexOf(line);
  if (text === null) {
    return { ...topic, notes: topic.notes.toSpliced(at, 1) };
  }
  if (topic.notes.some((n) => noteText(n) === text)) return null;
  const tag = TAG.exec(line)?.[0].trim();
  const next = tag ? `${text} ${tag}` : text;
  return { ...topic, notes: topic.notes.with(at, next) };
}
