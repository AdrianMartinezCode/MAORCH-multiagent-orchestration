import type { UseCase } from "../../../shared/use-case.ts";
import type { CancelThreadMessagesCommand } from "../../commands/cancel-thread-messages/cancel-thread-messages.command.ts";

/** Fails the thread's queued and claimed messages; returns their ids. */
export interface CancelThreadMessagesPort
  extends UseCase<CancelThreadMessagesCommand, string[]> {}
