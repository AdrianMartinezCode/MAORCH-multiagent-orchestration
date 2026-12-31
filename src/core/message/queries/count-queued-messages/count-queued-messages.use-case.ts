import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { CountQueuedMessagesPort } from "../../ports/in/count-queued-messages.port.ts";
import type { MessageQueue } from "../../ports/out/message.queue.ts";
import type { CountQueuedMessagesQuery } from "./count-queued-messages.query.ts";

export class CountQueuedMessagesUseCase implements CountQueuedMessagesPort {
  constructor(private readonly queue: Pick<MessageQueue, "queuedCounts">) {}

  execute(_query: CountQueuedMessagesQuery): Record<AgentId, number> {
    return this.queue.queuedCounts();
  }
}
