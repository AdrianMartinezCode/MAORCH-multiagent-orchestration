// The last words of the agent of a node that gave no result: the answer of its
// last turn, which is no message of the thread.
import { expect, it, onTestFinished } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { CoreOwnerThreadGateway } from "../../../src/features/workflows/adapters/out/core/core-owner-thread.gateway.ts";
import { enqueue } from "../../support/messages.ts";

it("gives the answer of the agent's last turn in the thread", () => {
  const store = new SqliteDatabase(":memory:");
  onTestFinished(() => store.close());
  const unused = (): never => {
    throw new Error("not used");
  };
  const gateway = new CoreOwnerThreadGateway(
    { execute: unused },
    store,
    store.turnReader,
    { execute: unused },
    { execute: unused },
    undefined,
  );
  const turn = (thread: string, answer: string) => {
    const message = enqueue(store, {
      thread,
      from: "lead",
      to: "builder",
      kind: "task",
      body: "go",
      hops: 0,
    });
    store.turns.save(
      {
        messageId: message.id,
        agent: "builder",
        outputText: answer,
        toolCalls: [],
      },
      [],
    );
  };
  expect(gateway.lastWords("task:t1", "builder")).toBe("");
  turn("task:t1", "First.");
  turn("task:t1", "I did it.");
  turn("task:t2", "Of another thread.");

  expect(gateway.lastWords("task:t1", "builder")).toBe("I did it.");
});
