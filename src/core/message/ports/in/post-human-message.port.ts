import type { UseCase } from "../../../shared/use-case.ts";
import type { PostHumanMessageCommand } from "../../commands/post-human-message/post-human-message.command.ts";
import type { Message } from "../../domain/model/message.ts";

/**
 * A message from the human, announced once it is stored. Throws
 * UnknownRecipientError or EmptyMessageError.
 */
export interface PostHumanMessagePort
  extends UseCase<PostHumanMessageCommand, Message> {}
