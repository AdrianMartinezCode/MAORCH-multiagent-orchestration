import { expect, it } from "vitest";
import { CountQueuedMessagesQuery } from "../../../src/core/message/queries/count-queued-messages/count-queued-messages.query.ts";
import { CountQueuedMessagesUseCase } from "../../../src/core/message/queries/count-queued-messages/count-queued-messages.use-case.ts";

it("returns the queue's queued counts", () => {
  const count = new CountQueuedMessagesUseCase({
    queuedCounts: () => ({ worker: 2, boss: 1 }),
  });
  expect(count.execute(new CountQueuedMessagesQuery())).toEqual({
    worker: 2,
    boss: 1,
  });
});
