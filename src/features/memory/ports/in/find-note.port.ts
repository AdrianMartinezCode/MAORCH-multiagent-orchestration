import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FoundNote } from "../../domain/model/note-view.ts";
import type { FindNoteQuery } from "../../queries/find-note/find-note.query.ts";

export interface FindNotePort
  extends UseCase<FindNoteQuery, FoundNote | null> {}
