import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FoundNote } from "../../domain/model/note-view.ts";
import type { ListNotesQuery } from "../../queries/list-notes/list-notes.query.ts";

/** Each note with what a write to it needs; a listing shows `note`. */
export interface ListNotesPort extends UseCase<ListNotesQuery, FoundNote[]> {}
