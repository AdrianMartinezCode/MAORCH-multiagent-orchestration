import { describe, expect, it } from "vitest";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";
import { FindMessageQuery } from "../../../src/core/message/queries/find-message/find-message.query.ts";
import { FindMessageUseCase } from "../../../src/core/message/queries/find-message/find-message.use-case.ts";

const stored: StoredMessage = {
  id: "m1",
  thread: "task:t_1",
  from: "human",
  to: "builder",
  kind: "tell",
  body: "hi",
  hops: 0,
  createdAt: "2027-01-01T00:00:00.000Z",
  status: "done",
  attempts: 1,
};

const queue: Pick<MessageQueue, "get"> = {
  get: (id) => (id === stored.id ? stored : null),
};

const find = (id: string) =>
  new FindMessageUseCase(queue).execute(new FindMessageQuery(id));

describe("FindMessageUseCase", () => {
  it("returns the stored message of the id", () => {
    expect(find("m1")).toEqual(stored);
  });

  it("returns null when no message has the id", () => {
    expect(find("m2")).toBeNull();
  });
});
