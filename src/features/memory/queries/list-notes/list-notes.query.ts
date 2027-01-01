import type { NoteFilter } from "../../domain/model/note-view.ts";

export class ListNotesQuery {
  constructor(
    readonly memoryRoot: string,
    readonly agent: string,
    readonly filter: NoteFilter = {},
  ) {}
}
