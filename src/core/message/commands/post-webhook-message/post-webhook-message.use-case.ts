import type { CheckAgentExistsPort } from "../../../agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { IdGenerator } from "../../../shared/id.generator.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { UnknownRecipientError } from "../../domain/errors/unknown-recipient.error.ts";
import type { Message } from "../../domain/model/message.ts";
import { Thread } from "../../domain/model/thread.ts";
import type { PostWebhookMessagePort } from "../../ports/in/post-webhook-message.port.ts";
import type { SendMessagePort } from "../../ports/in/send-message.port.ts";
import { SendMessageCommand } from "../send-message/send-message.command.ts";
import type { PostWebhookMessageCommand } from "./post-webhook-message.command.ts";

export class PostWebhookMessageUseCase implements PostWebhookMessagePort {
  constructor(
    private readonly checkAgentExists: CheckAgentExistsPort,
    private readonly ids: Pick<IdGenerator, "shortId">,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute({ source, to, body }: PostWebhookMessageCommand): Message {
    if (!this.checkAgentExists.execute(new CheckAgentExistsQuery(to))) {
      throw new UnknownRecipientError(`unknown agent '${to}'`);
    }
    const message = this.unitOfWork.run(() =>
      this.sendMessage.execute(
        new SendMessageCommand({
          thread: Thread.idFrom(this.ids.shortId()),
          from: `source:${source}`,
          to,
          kind: "event",
          body,
          hops: 0,
        }),
      ),
    );
    this.events.publish({ type: "message_queued", message });
    return message;
  }
}
