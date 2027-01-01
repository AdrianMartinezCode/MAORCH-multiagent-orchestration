import type { MemoryChange } from "../../domain/model/note-change.ts";
import type { ListNoteChangesPort } from "../../ports/in/list-note-changes.port.ts";
import type { NoteChangeRepository } from "../../ports/out/note-change.repository.ts";
import type { ListNoteChangesQuery } from "./list-note-changes.query.ts";

export class ListNoteChangesUseCase implements ListNoteChangesPort {
  constructor(
    private readonly noteChanges: Pick<NoteChangeRepository, "pending" | "all">,
  ) {}

  execute({ all }: ListNoteChangesQuery): MemoryChange[] {
    return all ? this.noteChanges.all() : this.noteChanges.pending();
  }
}
