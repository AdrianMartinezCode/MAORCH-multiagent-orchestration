import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ClaudeNote } from "../../domain/model/personal-notes.ts";
import type { RecallPersonalNoteQuery } from "../../queries/recall-personal-note/recall-personal-note.query.ts";

export interface RecallPersonalNotePort
  extends UseCase<RecallPersonalNoteQuery, ClaudeNote> {}
