import { expect, it } from "vitest";
import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import { ListThreadMessagesQuery } from "../../../src/core/message/queries/list-thread-messages/list-thread-messages.query.ts";
import { ListThreadMessagesUseCase } from "../../../src/core/message/queries/list-thread-messages/list-thread-messages.use-case.ts";

const message = { id: "m1", thread: "t1" } as StoredMessage;
const listThreadMessages = new ListThreadMessagesUseCase({
  threadMessages: (thread) => (thread === "t1" ? [message] : []),
});

it("gives the messages of a thread", () => {
  expect(listThreadMessages.execute(new ListThreadMessagesQuery("t1"))).toEqual(
    [message],
  );
});

it("gives none, and no error, for a thread with none", () => {
  expect(listThreadMessages.execute(new ListThreadMessagesQuery("t2"))).toEqual(
    [],
  );
});
