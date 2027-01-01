import type { MemoryChange } from "../../../domain/model/note-change.ts";

/** One change as a sentence: what happened or waits, to which note, from what to what. */
export type NoteChangeLineResponse = string;

export function noteChangeLine(
  c: MemoryChange,
  extra?: string,
): NoteChangeLineResponse {
  const to = c.op === "delete" ? "delete" : `"${c.newText}"`;
  return `${c.id} ${c.status}${extra ?? ""}: ${c.agent}, topic ${c.topic}, ${c.op}: "${c.oldText}" -> ${to}`;
}
