import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ForgetNoteCommand } from "../../commands/forget-note/forget-note.command.ts";

/** `notes` counts the ones left in the topic. */
export interface ForgetNotePort
  extends UseCase<ForgetNoteCommand, { notes: number }> {}
