import { expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { FailMessageCommand } from "../../../src/core/message/commands/fail-message/fail-message.command.ts";
import { FailMessageUseCase } from "../../../src/core/message/commands/fail-message/fail-message.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";

it("fails the message with the reason", () => {
  const queue = new InMemoryMessageQueue();
  queue.messages.push(aMessage(), aMessage({ id: "m2" }));
  new FailMessageUseCase(queue).execute(new FailMessageCommand("m1", "broke"));
  expect(queue.get("m1")).toMatchObject({
    status: "failed",
    lastError: "broke",
  });
  expect(queue.get("m2")?.status).toBe("queued");
});

it("is rolled back when the unit of work throws after it", () => {
  const store = new SqliteDatabase(":memory:");
  store.enqueue(aMessage());
  const fail = new FailMessageUseCase(store);
  expect(() =>
    new SqliteUnitOfWork(store).run(() => {
      fail.execute(new FailMessageCommand("m1", "broke"));
      expect(store.get("m1")?.status).toBe("failed");
      throw new Error("boom");
    }),
  ).toThrow("boom");
  expect(store.get("m1")?.status).toBe("queued");
  store.close();
});
