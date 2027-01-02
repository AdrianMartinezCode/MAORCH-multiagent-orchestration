import { describe, expect, it } from "vitest";
import { ClaimSubscriptionsCommand } from "../../../src/core/subscription/commands/claim-subscriptions/claim-subscriptions.command.ts";
import type { Claim } from "../../../src/core/subscription/domain/model/subscription.ts";
import { shared, who, world } from "./setup.ts";

const claim = (w: ReturnType<typeof world>, over: Partial<Claim>) =>
  w.claimSubscriptions.execute(
    new ClaimSubscriptionsCommand(who, {
      subscribe: [],
      unsubscribe: [],
      ...over,
    }),
  );

describe("ClaimSubscriptions", () => {
  it("moves a target from the shared subscriber, starting where that one stands", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1", "actionable", shared);
    w.event("t_1", "working");
    expect(claim(w, { subscribe: [{ target: "t_1" }] })).toEqual({
      subscribed: ["task:t_1"],
      unsubscribed: [],
      skipped: [],
    });
    expect(w.subscriptions.list(who)).toMatchObject([
      { target: "task:t_1", level: "actionable" },
    ]);
    expect(w.followed(shared)).toEqual([]);
    expect(w.subscriptions.state(who)?.taskCursor).toBe(0);
  });

  it("starts at the latest cursor without a shared subscriber, keeping the level", () => {
    const w = world();
    w.task("t_1");
    w.event("t_1", "working");
    claim(w, { subscribe: [{ target: "task:t_1", level: "all" }] });
    expect(w.subscriptions.list(who)).toMatchObject([{ level: "all" }]);
    expect(w.subscriptions.state(who)?.taskCursor).toBe(1);
  });

  it("starts a session that followed nothing at the latest cursor", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1");
    w.subscriptions.unsubscribe(who, "task:t_1");
    w.event("t_1", "working");
    claim(w, { subscribe: [{ target: "agent:worker" }] });
    expect(w.subscriptions.state(who)?.taskCursor).toBe(1);
  });

  it("starts a session that followed nothing where the shared one stands", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1");
    w.subscriptions.unsubscribe(who, "task:t_1");
    w.event("t_1", "submitted");
    w.follow("task:t_1", "actionable", shared);
    w.event("t_1", "working");
    claim(w, { subscribe: [{ target: "task:t_1" }] });
    expect(w.subscriptions.state(who)?.taskCursor).toBe(1);
  });

  it("keeps the cursor of a session that followed nothing and is ahead of the shared one", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1", "actionable", shared);
    w.event("t_1", "submitted");
    w.event("t_1", "working");
    w.follow("task:t_1");
    w.subscriptions.unsubscribe(who, "task:t_1");
    claim(w, { subscribe: [{ target: "task:t_1" }] });
    expect(w.subscriptions.state(who)?.taskCursor).toBe(2);
  });

  it("skips refused targets and ended tasks without an error", () => {
    const w = world();
    w.task("t_1");
    w.task("t_2", { state: "completed" });
    const out = claim(w, {
      subscribe: ["t_9", "nonsense", "t_2", "t_1"].map((target) => ({
        target,
      })),
    });
    expect(out.skipped).toEqual(["t_9", "nonsense", "task:t_2"]);
    expect(out.subscribed).toEqual(["task:t_1"]);
    expect(w.followed()).toEqual(["task:t_1"]);
  });

  it("unsubscribes from the session and the shared one, listing what was followed", () => {
    const w = world();
    w.follow("agent:worker");
    w.follow("task:t_1", "actionable", shared);
    const out = claim(w, {
      unsubscribe: ["t_1", "agent:worker", "task:t_5"],
    });
    expect(out.unsubscribed).toEqual(["task:t_1", "agent:worker"]);
    expect(w.followed()).toEqual([]);
    expect(w.followed(shared)).toEqual([]);
  });
});
