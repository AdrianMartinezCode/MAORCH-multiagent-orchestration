import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ConfirmNoteChangeCommand } from "../../commands/confirm-note-change/confirm-note-change.command.ts";
import type { MemoryChange } from "../../domain/model/note-change.ts";

export interface ConfirmNoteChangePort
  extends UseCase<ConfirmNoteChangeCommand, MemoryChange> {}
