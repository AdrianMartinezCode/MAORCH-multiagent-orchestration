import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { MemoryChange } from "../../domain/model/note-change.ts";
import type { ListNoteChangesQuery } from "../../queries/list-note-changes/list-note-changes.query.ts";

export interface ListNoteChangesPort
  extends UseCase<ListNoteChangesQuery, MemoryChange[]> {}
