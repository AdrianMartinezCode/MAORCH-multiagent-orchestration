import type { FoundNote } from "../../domain/model/note-view.ts";
import type { FindNotePort } from "../../ports/in/find-note.port.ts";
import type { ListNotesPort } from "../../ports/in/list-notes.port.ts";
import { ListNotesQuery } from "../list-notes/list-notes.query.ts";
import type { FindNoteQuery } from "./find-note.query.ts";

export class FindNoteUseCase implements FindNotePort {
  constructor(private readonly listNotes: ListNotesPort) {}

  execute({ memoryRoot, agent, noteId }: FindNoteQuery): FoundNote | null {
    const notes = this.listNotes.execute(new ListNotesQuery(memoryRoot, agent));
    return notes.find((found) => found.note.id === noteId) ?? null;
  }
}
