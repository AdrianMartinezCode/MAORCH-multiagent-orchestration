import type { UseCase } from "../../../shared/use-case.ts";
import type { SendMessageCommand } from "../../commands/send-message/send-message.command.ts";
import type { Message } from "../../domain/model/message.ts";

/**
 * Makes a message and puts it in the queue. Runs inside the sender's
 * transaction and announces nothing: the sender does, after the commit.
 */
export interface SendMessagePort extends UseCase<SendMessageCommand, Message> {}
