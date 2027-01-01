export class ListNoteChangesQuery {
  constructor(
    /** Decided changes too, newest first; else only the pending ones. */
    readonly all: boolean,
  ) {}
}
