import { expect, it } from "vitest";
import type { MessageStatus } from "../../../src/core/message/domain/model/message.ts";
import { CheckThreadBusyQuery } from "../../../src/core/message/queries/check-thread-busy/check-thread-busy.query.ts";
import { CheckThreadBusyUseCase } from "../../../src/core/message/queries/check-thread-busy/check-thread-busy.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";

const busy = (...statuses: MessageStatus[]) => {
  const threads = new InMemoryThreadReader();
  threads.messages.push(...statuses.map((status) => aMessage({ status })));
  return new CheckThreadBusyUseCase(threads).execute(
    new CheckThreadBusyQuery("chat"),
  );
};

it("is busy with a queued message", () => {
  expect(busy("done", "queued")).toBe(true);
});

it("is busy with a claimed message", () => {
  expect(busy("done", "claimed")).toBe(true);
});

it("is not busy when every message is done or failed", () => {
  expect(busy("done", "failed")).toBe(false);
});

it("is not busy with no messages", () => {
  expect(busy()).toBe(false);
});
