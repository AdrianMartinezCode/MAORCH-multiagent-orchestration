import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ClaudeNotes } from "../../domain/model/personal-notes.ts";
import type { GetPersonalNotesQuery } from "../../queries/get-personal-notes/get-personal-notes.query.ts";

export interface GetPersonalNotesPort
  extends UseCase<GetPersonalNotesQuery, ClaudeNotes> {}
