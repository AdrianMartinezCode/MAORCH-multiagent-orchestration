import { describe, expect, it } from "vitest";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { LiveAgentRegistry } from "../../../src/core/engine/live-agent.registry.ts";
import type { TurnStatus } from "../../../src/core/turn/domain/model/turn.ts";
import { aMessage } from "../fakes/a-message.ts";

function followed() {
  const events = new EventBus();
  const registry = new LiveAgentRegistry();
  const stop = registry.follow(events);
  const start = (id: string, agent = "worker") =>
    events.publish({
      type: "turn_started",
      agent,
      message: aMessage({ id, to: agent }),
    });
  const finish = (
    messageId: string,
    status: TurnStatus = "done",
    agent = "worker",
  ) => events.publish({ type: "turn_finished", agent, messageId, status });
  return { events, registry, stop, start, finish };
}

const metrics = {
  inputTokens: 1,
  cachedTokens: 2,
  outputTokens: 3,
  durationMs: 4,
};

describe("LiveAgentRegistry", () => {
  it("knows nothing of an agent with no events", () => {
    const { registry } = followed();

    expect(registry.run("worker")).toBeUndefined();
    expect(registry.live("worker")).toEqual([]);
  });

  it("records nothing before it follows the events", () => {
    const events = new EventBus();
    const registry = new LiveAgentRegistry();

    events.publish({
      type: "turn_started",
      agent: "worker",
      message: aMessage(),
    });

    expect(registry.run("worker")).toBeUndefined();
    expect(registry.live("worker")).toEqual([]);
  });

  it("counts a started turn and lists it as live", () => {
    const { registry, start } = followed();

    start("m1");

    expect(registry.run("worker")).toEqual({ last: "idle", running: 1 });
    expect(registry.live("worker")).toEqual([
      { messageId: "m1", agent: "worker", thread: "chat" },
    ]);
  });

  it("keeps each agent's turns apart", () => {
    const { registry, start } = followed();

    start("m1");
    start("m2", "boss");
    start("m3");

    expect(registry.run("worker")).toEqual({ last: "idle", running: 2 });
    expect(registry.run("boss")).toEqual({ last: "idle", running: 1 });
    expect(registry.live("worker").map((t) => t.messageId)).toEqual([
      "m1",
      "m3",
    ]);
    expect(registry.live("boss").map((t) => t.messageId)).toEqual(["m2"]);
  });

  it("keeps the latest metrics of a live turn", () => {
    const { events, registry, start } = followed();
    start("m1");

    events.publish({
      type: "turn_metrics",
      agent: "worker",
      messageId: "m1",
      metrics,
    });

    expect(registry.live("worker")).toEqual([
      { messageId: "m1", agent: "worker", thread: "chat", metrics },
    ]);
  });

  it("ignores the metrics of a turn it does not know", () => {
    const { events, registry } = followed();

    events.publish({
      type: "turn_metrics",
      agent: "worker",
      messageId: "m1",
      metrics,
    });

    expect(registry.live("worker")).toEqual([]);
  });

  it("drops a finished turn and records that it ended in an error", () => {
    const { registry, start, finish } = followed();
    start("m1");

    finish("m1", "failed");

    expect(registry.run("worker")).toEqual({ last: "error", running: 0 });
    expect(registry.live("worker")).toEqual([]);
  });

  it("takes a cancelled turn as idle, not as an error", () => {
    const { registry, start, finish } = followed();
    start("m1");

    finish("m1", "cancelled");

    expect(registry.run("worker")).toEqual({ last: "idle", running: 0 });
  });

  it("stops following when unsubscribed", () => {
    const { registry, stop, start, finish } = followed();
    start("m1");

    stop();
    finish("m1", "failed");
    start("m2");

    expect(registry.run("worker")).toEqual({ last: "idle", running: 1 });
    expect(registry.live("worker").map((t) => t.messageId)).toEqual(["m1"]);
  });
});
