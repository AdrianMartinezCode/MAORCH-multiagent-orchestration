import type { UseCase } from "../../../shared/use-case.ts";
import type { PostServerMessageCommand } from "../../commands/post-server-message/post-server-message.command.ts";
import type { Message } from "../../domain/model/message.ts";

/** Server code puts a message into a task's thread, as `[from server]`. */
export interface PostServerMessagePort
  extends UseCase<PostServerMessageCommand, Message> {}
