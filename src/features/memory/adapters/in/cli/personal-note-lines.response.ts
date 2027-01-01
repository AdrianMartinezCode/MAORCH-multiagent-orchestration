import type { ClaudeNotes } from "../../../domain/model/personal-notes.ts";

/** One line per Claude note of a repo, or that there is none. */
export type PersonalNoteLinesResponse = string[];

export function personalNoteLines(
  c: ClaudeNotes,
  indent: string,
): PersonalNoteLinesResponse {
  if (!c.exists) return [`${indent}no Claude notes in ${c.dir}`];
  const hooks = new Map(c.index.map((e) => [e.file, e.hook]));
  return c.notes.map((n) => {
    const text = n.description || hooks.get(n.file) || "";
    return `${indent}${n.file}${n.type ? ` (${n.type})` : ""}${text ? `: ${text}` : ""}`;
  });
}
