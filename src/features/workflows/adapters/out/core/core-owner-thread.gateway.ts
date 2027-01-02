// The owner's thread. `post-server-message` announces at once, so the engine
// sends as the server itself and leaves the announcing to after its commit.
import type { AgentId } from "../../../../../core/agent/domain/model/agent-id.ts";
import { SendMessageCommand } from "../../../../../core/message/commands/send-message/send-message.command.ts";
import { SERVER_SENDER } from "../../../../../core/message/domain/model/message.ts";
import type { SendMessagePort } from "../../../../../core/message/ports/in/send-message.port.ts";
import type { ThreadReader } from "../../../../../core/message/ports/out/thread.reader.ts";
import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { CheckThreadEndedPort } from "../../../../../core/task/ports/in/check-thread-ended.port.ts";
import type { CheckThreadQuietPort } from "../../../../../core/task/ports/in/check-thread-quiet.port.ts";
import { CheckThreadEndedQuery } from "../../../../../core/task/queries/check-thread-ended/check-thread-ended.query.ts";
import { CheckThreadQuietQuery } from "../../../../../core/task/queries/check-thread-quiet/check-thread-quiet.query.ts";
import type { TurnReader } from "../../../../../core/turn/ports/out/turn.reader.ts";
import type { Announce } from "../../../ports/out/node-task.gateway.ts";
import type {
  OwnerThreadGateway,
  OwnerThreadState,
  Posted,
} from "../../../ports/out/owner-thread.gateway.ts";

export class CoreOwnerThreadGateway implements OwnerThreadGateway {
  constructor(
    private readonly sendMessage: SendMessagePort,
    private readonly threads: Pick<ThreadReader, "threadMessages">,
    private readonly turns: Pick<TurnReader, "lastAnswer">,
    private readonly checkThreadEnded: CheckThreadEndedPort,
    private readonly checkThreadQuiet: CheckThreadQuietPort,
    private readonly events: Pick<EventPublisher, "publish"> | undefined,
  ) {}

  send(thread: string, to: string, body: string): Announce {
    return this.post(thread, to, body).announce;
  }

  post(thread: string, to: string, body: string): Posted {
    if (this.checkThreadEnded.execute(new CheckThreadEndedQuery(thread))) {
      return { announce: () => {} };
    }
    // It adds no hop, as `post-server-message` does.
    const message = this.sendMessage.execute(
      new SendMessageCommand({
        thread,
        from: SERVER_SENDER,
        to,
        kind: "tell",
        body,
        hops: this.threads.threadMessages(thread).at(-1)?.hops ?? 0,
      }),
    );
    return {
      messageId: message.id,
      announce: () => this.events?.publish({ type: "message_queued", message }),
    };
  }

  quiet(
    thread: string,
    ignoreSubtasks: readonly string[] = [],
  ): OwnerThreadState {
    return this.checkThreadQuiet.execute(
      new CheckThreadQuietQuery(thread, ignoreSubtasks),
    );
  }

  /** A turn's answer is no message, so it is asked for first. */
  lastWords(thread: string, agent: string): string {
    const answer = this.turns.lastAnswer(thread, agent as AgentId);
    if (answer) return answer;
    const said = this.threads.threadMessages(thread);
    return said.findLast((m) => m.from === agent)?.body ?? "";
  }
}
