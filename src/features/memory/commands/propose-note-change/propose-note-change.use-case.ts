// Stores a proposed edit or delete of one note and changes nothing on disk
// (ADR 0169). A newer proposal for the same note replaces the earlier one.

import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { InvalidNoteTextError } from "../../domain/errors/invalid-note-text.error.ts";
import { InvalidTopicError } from "../../domain/errors/invalid-topic.error.ts";
import { NoteNotFoundError } from "../../domain/errors/note-not-found.error.ts";
import { NOTE_MAX } from "../../domain/model/memory-section.ts";
import type { MemoryChange } from "../../domain/model/note-change.ts";
import type { FoundNote } from "../../domain/model/note-view.ts";
import { noteText } from "../../domain/model/topic.ts";
import type { FindNotePort } from "../../ports/in/find-note.port.ts";
import type { ProposeNoteChangePort } from "../../ports/in/propose-note-change.port.ts";
import type { NoteChangeRepository } from "../../ports/out/note-change.repository.ts";
import { FindNoteQuery } from "../../queries/find-note/find-note.query.ts";
import type { ProposeNoteChangeCommand } from "./propose-note-change.command.ts";

export class ProposeNoteChangeUseCase implements ProposeNoteChangePort {
  constructor(
    private readonly noteChanges: Pick<NoteChangeRepository, "propose">,
    private readonly findNote: FindNotePort,
    private readonly ids: Pick<IdGenerator, "shortId">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(command: ProposeNoteChangeCommand): MemoryChange {
    const { memoryRoot, proposedBy, agent, noteId, change } = command;
    const found = this.findNote.execute(
      new FindNoteQuery(memoryRoot, agent, noteId),
    );
    if (!found) throw new NoteNotFoundError(noteId, agent);
    const { note } = found;
    if (note.readOnly) {
      throw new InvalidTopicError(
        `topic '${note.topic}' is read-only (the old MEMORY.md)`,
      );
    }
    return this.noteChanges.propose({
      id: `mc_${this.ids.shortId()}`,
      proposedAt: new Date(this.clock.now()).toISOString(),
      agent,
      scope: note.scope,
      projectKey: note.project?.key ?? null,
      topic: note.topic,
      noteId: note.id,
      op: change.op,
      oldText: note.text,
      newText: change.op === "edit" ? newText(change.text, found) : null,
      proposedBy,
    });
  }
}

/** The text an edit gives the note, or why it may not be one. */
function newText(raw: string, { note, topic }: FoundNote): string {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "") throw new InvalidNoteTextError("text is empty");
  if (text.length > NOTE_MAX) {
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
  if (text === note.text) {
    throw new InvalidNoteTextError("text is the note's current text");
  }
  if (topic.notes.some((n) => noteText(n) === text)) {
    throw new InvalidNoteTextError(
      `another note in topic '${note.topic}' already says that`,
    );
  }
  return text;
}
