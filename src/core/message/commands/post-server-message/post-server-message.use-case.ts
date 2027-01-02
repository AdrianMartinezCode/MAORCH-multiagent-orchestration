import type { CheckAgentExistsPort } from "../../../agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../../task/ports/in/check-thread-ended.port.ts";
import { CheckThreadEndedQuery } from "../../../task/queries/check-thread-ended/check-thread-ended.query.ts";
import { ThreadEndedError } from "../../domain/errors/thread-ended.error.ts";
import { ThreadNotATaskError } from "../../domain/errors/thread-not-a-task.error.ts";
import { UnknownRecipientError } from "../../domain/errors/unknown-recipient.error.ts";
import { type Message, SERVER_SENDER } from "../../domain/model/message.ts";
import type { PostServerMessagePort } from "../../ports/in/post-server-message.port.ts";
import type { SendMessagePort } from "../../ports/in/send-message.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import { SendMessageCommand } from "../send-message/send-message.command.ts";
import type { PostServerMessageCommand } from "./post-server-message.command.ts";

/**
 * A message of the server's own in a task's thread. It adds no hop: it takes
 * the hops of the thread's latest message.
 */
export class PostServerMessageUseCase implements PostServerMessagePort {
  constructor(
    private readonly checkAgentExists: CheckAgentExistsPort,
    private readonly threads: Pick<ThreadReader, "threadMessages">,
    private readonly checkThreadEnded: CheckThreadEndedPort,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute({ thread, to, body }: PostServerMessageCommand): Message {
    if (!this.checkAgentExists.execute(new CheckAgentExistsQuery(to))) {
      throw new UnknownRecipientError(`unknown agent '${to}'`);
    }
    if (!Task.idOf(thread)) {
      throw new ThreadNotATaskError(thread);
    }
    if (this.checkThreadEnded.execute(new CheckThreadEndedQuery(thread))) {
      throw new ThreadEndedError(thread);
    }
    const message = this.unitOfWork.run(() =>
      this.sendMessage.execute(
        new SendMessageCommand({
          thread,
          from: SERVER_SENDER,
          to,
          kind: "tell",
          body,
          hops: this.threads.threadMessages(thread).at(-1)?.hops ?? 0,
        }),
      ),
    );
    this.events.publish({ type: "message_queued", message });
    return message;
  }
}
