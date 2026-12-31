import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { AnnounceEndedThreadsPort } from "../../ports/in/announce-ended-threads.port.ts";
import type { AnnounceEndedThreadsCommand } from "./announce-ended-threads.command.ts";

export class AnnounceEndedThreadsUseCase implements AnnounceEndedThreadsPort {
  constructor(private readonly events: Pick<EventPublisher, "emit">) {}

  execute({ ended }: AnnounceEndedThreadsCommand): void {
    for (const { thread, ids, approvals, questions } of ended) {
      if (ids.length > 0) {
        this.events.emit({
          type: "thread_cancelled",
          thread,
          messageIds: [...ids],
        });
      }
      for (const approval of approvals) {
        this.events.emit({ type: "approval_decided", approval });
      }
      for (const question of questions) {
        this.events.emit({ type: "question_answered", question });
      }
    }
  }
}
