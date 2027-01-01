import { expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { CancelThreadMessagesCommand } from "../../../src/core/message/commands/cancel-thread-messages/cancel-thread-messages.command.ts";
import { CancelThreadMessagesUseCase } from "../../../src/core/message/commands/cancel-thread-messages/cancel-thread-messages.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";

function setup() {
  const queue = new InMemoryMessageQueue();
  queue.messages.push(
    aMessage({ id: "queued" }),
    aMessage({ id: "claimed", status: "claimed", to: "helper" }),
    aMessage({ id: "done", status: "done" }),
    aMessage({ id: "other", thread: "elsewhere" }),
  );
  return { queue, cancel: new CancelThreadMessagesUseCase(queue) };
}

it("cancels the thread's queued and claimed messages with the reason and returns their ids", () => {
  const s = setup();
  const ids = s.cancel.execute(new CancelThreadMessagesCommand("chat", "stop"));
  expect(ids).toEqual(["queued", "claimed"]);
  expect(s.queue.get("queued")?.lastError).toBe("stop");
  expect(s.queue.get("claimed")?.lastError).toBe("stop");
  expect(s.queue.get("done")?.status).toBe("done");
  expect(s.queue.get("other")?.status).toBe("queued");
});

it("cancels only the messages to the given agent", () => {
  const s = setup();
  const ids = s.cancel.execute(
    new CancelThreadMessagesCommand("chat", "stop", "helper"),
  );
  expect(ids).toEqual(["claimed"]);
  expect(s.queue.get("claimed")?.status).toBe("failed");
  expect(s.queue.get("queued")?.status).toBe("queued");
});

it("is rolled back when the unit of work throws after it", () => {
  const store = new SqliteDatabase(":memory:");
  store.enqueue(aMessage());
  const cancel = new CancelThreadMessagesUseCase(store);
  expect(() =>
    new SqliteUnitOfWork(store).run(() => {
      cancel.execute(new CancelThreadMessagesCommand("chat", "stop"));
      expect(store.get("m1")?.status).toBe("failed");
      throw new Error("boom");
    }),
  ).toThrow("boom");
  expect(store.get("m1")?.status).toBe("queued");
  store.close();
});
