import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { AnnounceEndedThreadsPort } from "../../ports/in/announce-ended-threads.port.ts";
import type { AnnounceEndedThreadsCommand } from "./announce-ended-threads.command.ts";

export class AnnounceEndedThreadsUseCase implements AnnounceEndedThreadsPort {
  constructor(private readonly events: Pick<EventPublisher, "publish">) {}

  execute({ ended }: AnnounceEndedThreadsCommand): void {
    for (const { thread, ids, approvals, questions } of ended) {
      if (ids.length > 0) {
        this.events.publish({
          type: "thread_cancelled",
          thread,
          messageIds: [...ids],
        });
      }
      for (const approval of approvals) {
        this.events.publish({ type: "approval_decided", approval });
      }
      for (const question of questions) {
        this.events.publish({ type: "question_answered", question });
      }
    }
  }
}
