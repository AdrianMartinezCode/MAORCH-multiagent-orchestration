import type { UseCase } from "../../../shared/use-case.ts";
import type { PostWebhookMessageCommand } from "../../commands/post-webhook-message/post-webhook-message.command.ts";
import type { Message } from "../../domain/model/message.ts";

/**
 * An outside event as a message in a new thread, announced once it is stored.
 * Throws UnknownRecipientError.
 */
export interface PostWebhookMessagePort
  extends UseCase<PostWebhookMessageCommand, Message> {}
