import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RecordReactionCommand } from "../../commands/record-reaction/record-reaction.command.ts";
import type { Feedback } from "../../domain/model/feedback.ts";

/** The stored reaction, or null when it must not be stored. */
export interface RecordReactionPort
  extends UseCase<RecordReactionCommand, Feedback | null> {}
