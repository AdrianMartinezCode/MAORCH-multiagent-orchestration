import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RejectNoteChangeCommand } from "../../commands/reject-note-change/reject-note-change.command.ts";
import type { MemoryChange } from "../../domain/model/note-change.ts";

export interface RejectNoteChangePort
  extends UseCase<RejectNoteChangeCommand, MemoryChange> {}
