import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FsAgentFolderReader as Agent } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import type { ActionPolicy } from "../src/core/gate/ports/out/action.policy.ts";
import type { EventPublisher } from "../src/core/shared/event.publisher.ts";
import type { TurnOutcome } from "../src/core/turn/domain/model/turn.ts";
import { dispatcherProcess } from "../src/main/engine.module.ts";
import { testClock } from "./clock.ts";
import { Harness } from "./harness.ts";
import { enqueue } from "./support/messages.ts";
import { seedTask } from "./support/seed-task.ts";
import { cancelThread, taskPorts } from "./support/tasks.ts";

// Behaviour of the dispatcher that must survive moving its writes to use cases.

let h: Harness;
let calls: string[];
let outcomes: TurnOutcome[];
/** Ends what a test left blocked, so its loop ends before the store closes. */
let finish: () => void;
let mayFinish: Promise<void>;
let run: Promise<unknown> | undefined;

beforeEach(() => {
  h = new Harness();
  calls = [];
  outcomes = [];
  mayFinish = new Promise((resolve) => {
    finish = resolve;
  });
  run = undefined;
});
afterEach(async () => {
  finish();
  await run?.catch(() => {});
  vi.restoreAllMocks();
  h.cleanup();
});

/** A dispatcher over real agent folders `a` and `b`, a fake gate and runner. */
function dispatcherOver(opts: {
  gate: ActionPolicy;
  now?: () => number;
  events?: EventPublisher;
  deliver?: () => Promise<void>;
  onTick?: () => void;
}) {
  const agents = new Map(
    ["a", "b"].map((id) => [id, new Agent({ dir: h.writeAgent(id, []) })]),
  );
  return dispatcherProcess({
    clock: { ...testClock(opts.now), sleep: () => sleep(1) },
    store: h.store,
    tasks: taskPorts(h.store),
    agents: (id) => agents.get(id),
    runners: {
      native: {
        deliver: async (message) => {
          calls.push(message.body);
          await opts.deliver?.();
          return { status: "done" };
        },
      },
    },
    gate: opts.gate,
    ...(opts.events && { events: opts.events }),
    onTurn: (o) => outcomes.push(o),
  });
}

const put = (to: string, body: string, thread = `thread-${body}`) =>
  enqueue(h.store, {
    thread,
    from: "human",
    to,
    kind: "tell",
    body,
    hops: 0,
  });

describe("dispatcher pins", () => {
  it("asks an agent whose rules do not load again at most once per pollMs while another turn runs", async () => {
    let now = Date.now();
    let asked = 0;
    let passes = 0;
    const dispatcher = dispatcherOver({
      now: () => now,
      deliver: () => mayFinish,
      gate: {
        decide: async (input) => {
          if (input.agent !== "a") return { decision: "allow", rule: "test" };
          asked++;
          // Yields to the timers, so a loop that asks too often fails the test
          // instead of starving it.
          await sleep(1);
          return { decision: "deny", rule: "rules_error/0" };
        },
      },
    });
    const held = put("a", "held");
    put("b", "long");
    const result = dispatcher.runUntilIdle({
      parallel: 2,
      pollMs: 1000,
      onTick: () => passes++,
    });
    run = result;
    const morePasses = async () => {
      const target = passes + 20;
      await vi.waitFor(() => expect(passes).toBeGreaterThan(target));
    };

    await vi.waitFor(() => expect(calls).toEqual(["long"]));
    await morePasses();
    expect(asked).toBe(1);

    now += 1000;
    await morePasses();
    expect(asked).toBe(2);
    expect(h.store.get(held.id)).toMatchObject({
      status: "queued",
      attempts: 0,
    });

    finish();
    await expect(result).resolves.toEqual({ turns: 1, stopped: "paused" });
  });

  it("does not run a turn cancelled while the gate was deciding", async () => {
    let deciding = false;
    const dispatcher = dispatcherOver({
      gate: {
        decide: async () => {
          deciding = true;
          await mayFinish;
          return { decision: "allow", rule: "test" };
        },
      },
    });
    const task = seedTask(h.store.tasks, {
      agent: "a",
      requestedBy: "human",
      input: "one",
    });
    const message = put("a", "one", task.thread);
    const result = dispatcher.runUntilIdle();
    run = result;
    await vi.waitFor(() => expect(deciding).toBe(true));
    expect(h.store.get(message.id)?.status).toBe("claimed");

    cancelThread({ store: h.store, tasks: taskPorts(h.store) }, task.thread);
    finish();
    await result;

    expect(calls).toEqual([]);
    expect(outcomes.map((o) => o.status)).toEqual(["cancelled"]);
    expect(h.store.tasks.events(task.id).map((e) => e.type)).not.toContain(
      "run.started",
    );
  });

  it("publishes turn_started before the denial's writes", async () => {
    const message = put("a", "one");
    const order: string[] = [];
    const audit = h.store.audit.bind(h.store);
    vi.spyOn(h.store, "audit").mockImplementation((entry) => {
      order.push("audit");
      audit(entry);
    });
    const fail = h.store.fail.bind(h.store);
    vi.spyOn(h.store, "fail").mockImplementation((id, error) => {
      order.push("fail");
      fail(id, error);
    });
    const dispatcher = dispatcherOver({
      gate: {
        decide: async () => ({ decision: "deny", rule: "turn_limit/1" }),
      },
      events: {
        publish: (event) => {
          if (event.type !== "turn_started") return;
          order.push(`turn_started ${h.store.get(message.id)?.status}`);
        },
      },
    });

    await dispatcher.runOnce();

    expect(order).toEqual(["turn_started claimed", "audit", "fail"]);
    expect(h.store.get(message.id)?.status).toBe("failed");
  });
});
