import { describe, expect, it } from "vitest";
import { WaitForNoticesCommand } from "../../../src/core/subscription/commands/wait-for-notices/wait-for-notices.command.ts";
import { who, world } from "./setup.ts";

const wait = (w: ReturnType<typeof world>, seconds: number) =>
  w.waitForNotices.execute(new WaitForNoticesCommand(who, seconds));

const following = () => {
  const w = world();
  w.task("t_1");
  w.follow("task:t_1");
  return w;
};

const SUBMITTED = "[agentbus] [worker · t_1] submitted: do it";
const FAILED = "[agentbus] [worker · t_1] failed: boom";

describe("WaitForNotices", () => {
  it("returns at once for a session that follows nothing", async () => {
    const w = world();
    expect(await wait(w, 10)).toEqual({ subscribed: false, notices: [] });
    expect(w.clock.time).toBe(0);
  });

  it("delivers every pending notice at once when one wakes", async () => {
    const w = following();
    w.event("t_1", "submitted");
    w.event("t_1", "failed", { error: "boom" });
    expect(await wait(w, 10)).toEqual({
      subscribed: true,
      notices: [SUBMITTED, FAILED],
    });
    expect(w.clock.time).toBe(0);
  });

  it("returns when a waking notice arrives during the wait", async () => {
    const w = following();
    w.clock.onSleep = () => {
      if (w.clock.time === 2000) w.event("t_1", "failed", { error: "boom" });
    };
    expect(await wait(w, 10)).toEqual({ subscribed: true, notices: [FAILED] });
    expect(w.clock.time).toBe(2000);
  });

  it("waits 25 s at most, leaving what does not wake for later", async () => {
    const w = following();
    w.event("t_1", "submitted");
    expect(await wait(w, 100)).toEqual({ subscribed: true, notices: [] });
    expect(w.clock.time).toBe(25_000);
    expect(w.subscriptions.state(who)?.taskCursor).toBe(0);
  });

  it("delivers a backlog past one scan at once, though nothing wakes", async () => {
    const w = following();
    w.event("t_1", "submitted");
    w.backlog();
    expect(await wait(w, 10)).toEqual({
      subscribed: true,
      notices: [SUBMITTED],
    });
    expect(w.clock.time).toBe(0);
    expect(w.subscriptions.state(who)?.taskCursor).toBeGreaterThan(0);
  });

  it("moves nothing when aborted while it sleeps, leaving the notice for the next waiter", async () => {
    const w = following();
    const controller = new AbortController();
    w.clock.onSleep = () => {
      w.clock.onSleep = () => {};
      w.event("t_1", "failed", { error: "boom" });
      controller.abort();
    };
    const before = w.subscriptions.state(who);
    const command = new WaitForNoticesCommand(who, 10, 1000, controller.signal);
    expect(await w.waitForNotices.execute(command)).toEqual({
      subscribed: true,
      notices: [],
    });
    expect(w.subscriptions.state(who)).toEqual(before);
    expect(await wait(w, 10)).toEqual({ subscribed: true, notices: [FAILED] });
  });

  it("ends the wait with no notices once the signal is aborted", async () => {
    const w = following();
    const command = new WaitForNoticesCommand(
      who,
      10,
      1000,
      AbortSignal.abort(),
    );
    expect(await w.waitForNotices.execute(command)).toEqual({
      subscribed: true,
      notices: [],
    });
    expect(w.clock.time).toBe(0);
  });
});
