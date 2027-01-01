// A change an outside session proposed to an agent's notes (ADR 0169).
import { ChangeConflictError } from "../errors/change-conflict.error.ts";
import { InvalidNoteTextError } from "../errors/invalid-note-text.error.ts";
import { isNoteTooLong, NOTE_MAX, noteLine } from "./memory-section.ts";
import { noteText } from "./topic.ts";

export type ChangeOp = "edit" | "delete";

export type ChangeStatus =
  | "pending"
  | "applied"
  | "rejected"
  | "replaced"
  | "stale";

/** One proposed edit or delete of one note: the exact note and texts, nothing a retry could widen. */
export type MemoryChange = {
  readonly id: string;
  readonly agent: string;
  readonly scope: "role" | "project";
  /** The project folder key; null for role notes. */
  readonly projectKey: string | null;
  readonly topic: string;
  readonly noteId: string;
  readonly op: ChangeOp;
  readonly oldText: string;
  /** Null for a delete. */
  readonly newText: string | null;
  readonly proposedBy: string;
  readonly proposedAt: string;
  readonly status: ChangeStatus;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly reason: string | null;
};

export type NewMemoryChange = Pick<
  MemoryChange,
  | "id"
  | "agent"
  | "scope"
  | "projectKey"
  | "topic"
  | "noteId"
  | "op"
  | "oldText"
  | "newText"
  | "proposedBy"
  | "proposedAt"
>;

/** Only a pending change may be confirmed or rejected. */
export function assertPending({ id, status }: MemoryChange): void {
  if (status !== "pending") {
    throw new ChangeConflictError(`change ${id} is ${status}, not pending`);
  }
}

/**
 * The text a proposed edit gives a note, or why it may not be one. `current` is
 * the note's text, its topic and that topic's stored lines.
 */
export function proposedText(
  raw: string,
  current: { text: string; topic: string; notes: readonly string[] },
): string {
  const text = noteLine(raw);
  if (text === "") throw new InvalidNoteTextError("text is empty");
  if (isNoteTooLong(text)) {
    throw new InvalidNoteTextError(
      `the text has ${text.length} characters; keep it to ${NOTE_MAX}`,
    );
  }
  if (
    text.includes("<!--") ||
    text.includes("-->") ||
    noteText(text) !== text
  ) {
    throw new InvalidNoteTextError("text may not hold a msg tag");
  }
  if (text === current.text) {
    throw new InvalidNoteTextError("text is the note's current text");
  }
  if (current.notes.some((n) => noteText(n) === text)) {
    throw new InvalidNoteTextError(
      `another note in topic '${current.topic}' already says that`,
    );
  }
  return text;
}
