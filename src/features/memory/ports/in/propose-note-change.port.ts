import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ProposeNoteChangeCommand } from "../../commands/propose-note-change/propose-note-change.command.ts";
import type { MemoryChange } from "../../domain/model/note-change.ts";

export interface ProposeNoteChangePort
  extends UseCase<ProposeNoteChangeCommand, MemoryChange> {}
