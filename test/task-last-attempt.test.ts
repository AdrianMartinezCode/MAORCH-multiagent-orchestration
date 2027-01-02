// A message the queue gives up on, because a server stop cut off its last
// attempt, ends its task instead of leaving it `working` forever.

import { afterEach, beforeEach, expect, it } from "vitest";
import { EventBus } from "../src/adapters/out/memory/event-bus.ts";
import type { Caller } from "../src/core/shared/caller.ts";
import type { LiveEvent } from "../src/core/shared/live-event.ts";
import { StartTaskRunCommand } from "../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { Harness, text } from "./harness.ts";
import { enqueue } from "./support/messages.ts";
import { seedTask } from "./support/seed-task.ts";
import { taskPorts } from "./support/tasks.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

/** A task whose message is on its last attempt when the server stops and starts. */
function cutOff(by: Caller) {
  const task = seedTask(h.store.tasks, {
    agent: "writer",
    requestedBy: by,
    input: "work",
    replyThread: "t1",
  });
  const message = enqueue(h.store, {
    thread: task.thread,
    from: by,
    to: "writer",
    kind: "task",
    body: "work",
    hops: 0,
  });
  for (let i = 1; i < h.store.maxAttempts; i++) {
    h.store.claimNext();
    h.store.release(message.id, "boom");
  }
  const last = h.store.claimNext();
  if (!last) throw new Error("no last attempt");
  taskPorts(h.store).startTaskRun.execute(new StartTaskRunCommand(last));
  expect(h.store.recover()).toBe(1);
  return { task, message };
}

it("fails the task and tells its caller", async () => {
  const bus = new EventBus();
  const events: LiveEvent[] = [];
  bus.subscribe((e) => events.push(e));
  const { runner } = h.setup(
    { writer: [[text("unused")]], planner: () => [text("noted")] },
    { events: bus },
  );
  const { task, message } = cutOff("planner");

  await runner.runUntilIdle();

  expect(h.store.get(message.id)).toMatchObject({
    status: "failed",
    lastError: "boom",
  });
  expect(h.store.tasks.get(task.id)).toMatchObject({
    state: "failed",
    error: "boom",
  });
  const told = h.store.threadMessages("t1").filter((m) => m.to === "planner");
  expect(told.map((m) => [m.body, m.status])).toEqual([
    [`Task ${task.id} (writer) failed: boom`, "done"],
  ]);
  expect(
    events.filter(
      (e) => e.type === "message_queued" && e.message.id === told[0]?.id,
    ),
  ).toHaveLength(1);
});

it("gives up on a message outside a task without a notice", async () => {
  const { runner } = h.setup({ writer: [[text("unused")]] });
  const message = h.fromHuman("writer", "hello", "plain");
  for (let i = 0; i < h.store.maxAttempts; i++) {
    h.store.claimNext();
    h.store.release(message.id, "boom");
  }
  expect(await runner.runUntilIdle()).toEqual({ turns: 0, stopped: "idle" });
  expect(h.store.get(message.id)?.status).toBe("failed");
  expect(h.store.threadMessages("plain")).toHaveLength(1);
});
