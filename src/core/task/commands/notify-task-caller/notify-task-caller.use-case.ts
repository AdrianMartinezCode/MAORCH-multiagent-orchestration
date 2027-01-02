import { SendMessageCommand } from "../../../message/commands/send-message/send-message.command.ts";
import {
  type Message,
  SERVER_SENDER,
} from "../../../message/domain/model/message.ts";
import type { SendMessagePort } from "../../../message/ports/in/send-message.port.ts";
import { Task } from "../../domain/model/task.ts";
import {
  callerBody,
  conversationBody,
  hasInbox,
  openedForConversation,
} from "../../domain/model/task-notice.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { NotifyTaskCallerCommand } from "./notify-task-caller.command.ts";

/**
 * Posts the task's news to an agent caller's inbox, in the thread it asked from.
 * Posts nothing when the one who created the task follows it itself
 * (`notifiesCaller` false). `body` replaces the usual text (the first-timeout
 * notice, ADR 0116). Runs inside the caller's transaction.
 */
export class NotifyTaskCallerUseCase implements NotifyTaskCallerPort {
  constructor(private readonly sendMessage: SendMessagePort) {}

  execute({ task, question, body }: NotifyTaskCallerCommand): Message | null {
    if (task.notifiesCaller === false) return null;
    if (openedForConversation(task)) {
      // Only its end: a question of it goes to the human as usual.
      if (question !== undefined || !Task.isFinal(task.state)) return null;
      return this.sendMessage.execute(
        new SendMessageCommand({
          thread: task.replyThread,
          from: SERVER_SENDER,
          to: task.agent,
          kind: "tell",
          ...(task.cause && { cause: task.cause }),
          body: conversationBody(task),
          hops: 0,
        }),
      );
    }
    if (!hasInbox(task.requestedBy)) return null;
    return this.sendMessage.execute(
      new SendMessageCommand({
        thread: task.replyThread ?? task.thread,
        from: task.agent,
        to: task.requestedBy,
        kind: "reply",
        ...(task.cause && { replyTo: task.cause, cause: task.cause }),
        body: body ?? callerBody(task, question),
        hops: 0,
      }),
    );
  }
}
