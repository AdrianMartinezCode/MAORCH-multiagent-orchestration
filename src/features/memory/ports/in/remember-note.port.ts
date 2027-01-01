import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RememberNoteCommand } from "../../commands/remember-note/remember-note.command.ts";

/** `added: false`: that note was saved before; `notes` counts the topic's. */
export interface RememberNotePort
  extends UseCase<RememberNoteCommand, { added: boolean; notes: number }> {}
