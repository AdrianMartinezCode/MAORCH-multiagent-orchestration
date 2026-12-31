import { expect, it, vi } from "vitest";
import { ThreadNotFoundError } from "../../../src/core/message/domain/errors/thread-not-found.error.ts";
import { GetThreadMetricsQuery } from "../../../src/core/message/queries/get-thread-metrics/get-thread-metrics.query.ts";
import { GetThreadMetricsUseCase } from "../../../src/core/message/queries/get-thread-metrics/get-thread-metrics.use-case.ts";
import { instanceMetrics } from "../../../src/core/turn/domain/model/instance-metrics.ts";
import { aMessage } from "../fakes/a-message.ts";
import { InMemoryThreadReader } from "../fakes/in-memory-thread.reader.ts";
import { refusal } from "../fakes/refusal.ts";

const turns = [
  { agent: "worker", at: "2026-01-01T00:00:00.000Z" },
  {
    agent: "worker",
    at: "2026-01-01T00:01:00.000Z",
    metrics: {
      inputTokens: 10,
      cachedTokens: 5,
      outputTokens: 2,
      durationMs: 100,
    },
  },
];

const measuring = () => {
  const threads = new InMemoryThreadReader();
  threads.messages.push(aMessage());
  threads.turns.set("chat", turns);
  return {
    metrics: new GetThreadMetricsUseCase(threads),
    messageReads: vi.spyOn(threads, "threadMessages"),
    turnReads: vi.spyOn(threads, "threadTurnMetrics"),
  };
};

it("returns the totals per agent over the thread's turns", () => {
  expect(
    measuring().metrics.execute(new GetThreadMetricsQuery("chat")),
  ).toEqual(instanceMetrics(turns));
});

it("reads the messages and the turns once each", () => {
  const { metrics, messageReads, turnReads } = measuring();
  metrics.execute(new GetThreadMetricsQuery("chat"));
  expect(messageReads).toHaveBeenCalledTimes(1);
  expect(turnReads).toHaveBeenCalledTimes(1);
});

it("refuses an unknown thread without reading its turns", () => {
  const { metrics, messageReads, turnReads } = measuring();
  expect(
    refusal(() => metrics.execute(new GetThreadMetricsQuery("nope"))),
  ).toEqual([ThreadNotFoundError, "no thread 'nope'"]);
  expect(messageReads).toHaveBeenCalledTimes(1);
  expect(turnReads).not.toHaveBeenCalled();
});
