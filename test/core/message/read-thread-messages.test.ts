import { expect, it } from "vitest";
import { ThreadNotFoundError } from "../../../src/core/message/domain/errors/thread-not-found.error.ts";
import { ReadThreadMessagesQuery } from "../../../src/core/message/queries/read-thread-messages/read-thread-messages.query.ts";
import { ReadThreadMessagesUseCase } from "../../../src/core/message/queries/read-thread-messages/read-thread-messages.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";
import { refusal } from "../fakes/refusal.ts";

it("returns the thread's messages only", () => {
  const threads = new InMemoryThreadReader();
  threads.messages.push(
    aMessage({ id: "m1" }),
    aMessage({ id: "m2", thread: "other" }),
    aMessage({ id: "m3" }),
  );
  const read = new ReadThreadMessagesUseCase(threads);
  expect(read.execute(new ReadThreadMessagesQuery("chat"))).toEqual([
    aMessage({ id: "m1" }),
    aMessage({ id: "m3" }),
  ]);
});

it("refuses a thread with no messages", () => {
  const read = new ReadThreadMessagesUseCase(new InMemoryThreadReader());
  expect(
    refusal(() => read.execute(new ReadThreadMessagesQuery("nope"))),
  ).toEqual([ThreadNotFoundError, "no thread 'nope'"]);
});

it("refuses with a not_found error", () => {
  expect(new ThreadNotFoundError("nope").kind).toBe("not_found");
});
