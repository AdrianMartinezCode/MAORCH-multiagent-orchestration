import type { StoredMessage } from "../../message/domain/model/message.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { StartTurnCommand } from "./start-turn.command.ts";

/**
 * Starts the run of the task, if the message is still claimed, and returns the
 * message as stored.
 */
export interface StartTurnPort
  extends UseCase<StartTurnCommand, StoredMessage | null> {}
