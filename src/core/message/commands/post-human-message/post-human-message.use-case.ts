import { UnknownTeamError } from "../../../agent/domain/errors/unknown-team.error.ts";
import type { Target } from "../../../agent/domain/model/team-address.ts";
import type { CheckAgentExistsPort } from "../../../agent/ports/in/check-agent-exists.port.ts";
import type { ResolveAddressPort } from "../../../agent/ports/in/resolve-address.port.ts";
import { CheckAgentExistsQuery } from "../../../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import { ResolveAddressQuery } from "../../../agent/queries/resolve-address/resolve-address.query.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { IdGenerator } from "../../../shared/id.generator.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { EmptyMessageError } from "../../domain/errors/empty-message.error.ts";
import { UnknownRecipientError } from "../../domain/errors/unknown-recipient.error.ts";
import type { Message } from "../../domain/model/message.ts";
import { Thread } from "../../domain/model/thread.ts";
import type { PostHumanMessagePort } from "../../ports/in/post-human-message.port.ts";
import type { SendMessagePort } from "../../ports/in/send-message.port.ts";
import { SendMessageCommand } from "../send-message/send-message.command.ts";
import type { PostHumanMessageCommand } from "./post-human-message.command.ts";

export class PostHumanMessageUseCase implements PostHumanMessagePort {
  constructor(
    private readonly resolveAddress: ResolveAddressPort,
    private readonly checkAgentExists: CheckAgentExistsPort,
    /** The `agents/` folder, named in the error. */
    private readonly agentsDir: string,
    private readonly ids: Pick<IdGenerator, "shortId">,
    private readonly sendMessage: SendMessagePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: Pick<EventPublisher, "publish">,
  ) {}

  execute({ to, body, thread }: PostHumanMessageCommand): Message {
    const { agent, team } = this.addressee(to);
    if (!this.checkAgentExists.execute(new CheckAgentExistsQuery(agent))) {
      throw new UnknownRecipientError(
        `unknown agent '${agent}' (no ${agent}/agent.md in ${this.agentsDir})`,
      );
    }
    if (!body.trim()) throw new EmptyMessageError();
    const message = this.unitOfWork.run(() =>
      this.sendMessage.execute(
        new SendMessageCommand({
          thread: thread || Thread.idFrom(this.ids.shortId()),
          from: "human",
          to: agent,
          kind: "tell",
          body,
          hops: 0,
          ...(team && { team }),
        }),
      ),
    );
    this.events.publish({ type: "message_queued", message });
    return message;
  }

  /** The agent `to` names, with its team; an unknown team is nobody to send to. */
  private addressee(to: string): Target {
    try {
      return this.resolveAddress.execute(new ResolveAddressQuery(to));
    } catch (e) {
      if (!(e instanceof UnknownTeamError)) throw e;
      throw new UnknownRecipientError(e.message);
    }
  }
}
