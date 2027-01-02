import { expect, it } from "vitest";
import { ThreadNotFoundError } from "../../../src/core/message/domain/errors/thread-not-found.error.ts";
import { ReadConversationQuery } from "../../../src/core/message/queries/read-conversation/read-conversation.query.ts";
import { ReadConversationUseCase } from "../../../src/core/message/queries/read-conversation/read-conversation.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";
import { refusal } from "../fakes/refusal.ts";

const asked = aMessage({ id: "m1", from: "boss", to: "worker" });
const answered = aMessage({ id: "m2", from: "worker", to: "boss" });

const reading = () => {
  const threads = new InMemoryThreadReader();
  threads.messages.push(
    asked,
    aMessage({ id: "m3", from: "boss", to: "tester" }),
    answered,
  );
  return new ReadConversationUseCase(threads);
};

it("returns the messages between the two, in both directions", () => {
  expect(
    reading().execute(new ReadConversationQuery("chat", "worker", "boss")),
  ).toEqual([asked, answered]);
});

it("returns nothing for a pair that never talked in a known thread", () => {
  expect(
    reading().execute(new ReadConversationQuery("chat", "worker", "tester")),
  ).toEqual([]);
});

it("refuses an unknown thread", () => {
  expect(
    refusal(() =>
      reading().execute(new ReadConversationQuery("nope", "boss", "worker")),
    ),
  ).toEqual([ThreadNotFoundError, "no thread 'nope'"]);
});
