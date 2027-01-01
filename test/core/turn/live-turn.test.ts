import { describe, expect, it } from "vitest";
import type { LiveEvent } from "../../../src/core/shared/live-event.ts";
import {
  type LiveTurn,
  liveTurnAfter,
} from "../../../src/core/turn/domain/model/live-turn.ts";
import { aMessage } from "../fakes/a-message.ts";

const metrics = {
  inputTokens: 1,
  cachedTokens: 2,
  outputTokens: 3,
  durationMs: 4,
};
const running: LiveTurn = { messageId: "m1", agent: "worker", thread: "chat" };
const at = "2027-01-01T00:00:00.000Z";
const measured: LiveEvent = {
  type: "turn_metrics",
  agent: "worker",
  messageId: "m1",
  metrics,
  at,
};
const finished: LiveEvent = {
  type: "turn_finished",
  agent: "worker",
  messageId: "m1",
  status: "done",
  at,
};

describe("liveTurnAfter", () => {
  it("makes the turn of a started turn", () => {
    const e: LiveEvent = {
      type: "turn_started",
      agent: "worker",
      message: aMessage({ id: "m1", to: "worker" }),
      at,
    };

    expect(liveTurnAfter(e, undefined)).toStrictEqual({
      messageId: "m1",
      turn: running,
    });
  });

  it("adds the metrics to a new turn and leaves the one before untouched", () => {
    const before = { ...running };

    const after = liveTurnAfter(measured, before);

    expect(after).toStrictEqual({
      messageId: "m1",
      turn: { ...running, metrics },
    });
    expect(after?.turn).not.toBe(before);
    expect(before).toStrictEqual(running);
  });

  it("makes no turn from the metrics of a turn it does not know", () => {
    expect(liveTurnAfter(measured, undefined)).toStrictEqual({
      messageId: "m1",
      turn: undefined,
    });
  });

  it.each([
    ["a known turn", running],
    ["an unknown turn", undefined],
  ])("drops the turn when %s finishes", (_case, before) => {
    expect(liveTurnAfter(finished, before)).toStrictEqual({
      messageId: "m1",
      turn: undefined,
    });
  });

  it("is null for an event that does not concern turns", () => {
    const e: LiveEvent = { type: "message_queued", message: aMessage(), at };

    expect(liveTurnAfter(e, running)).toBeNull();
  });
});
