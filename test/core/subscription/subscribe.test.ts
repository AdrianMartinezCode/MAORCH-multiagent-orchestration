import { describe, expect, it } from "vitest";
import { SubscribeCommand } from "../../../src/core/subscription/commands/subscribe/subscribe.command.ts";
import { TargetTaskNotFoundError } from "../../../src/core/subscription/domain/errors/target-task-not-found.error.ts";
import { who, world } from "./setup.ts";

describe("Subscribe", () => {
  it("starts a new subscriber at the latest cursor, storing the normalized target", () => {
    const w = world();
    w.task("t_1");
    w.event("t_1", "submitted");
    w.event("t_1", "working");
    const sub = w.subscribe.execute(new SubscribeCommand(who, "t_1"));
    expect(sub).toMatchObject({ target: "task:t_1", level: "actionable" });
    expect(w.subscriptions.list(who)).toEqual([sub]);
    expect(w.subscriptions.state(who)).toEqual({ taskCursor: 2, told: [] });
  });

  it("stores nothing for a target the caller may not follow", () => {
    const w = world();
    expect(() =>
      w.subscribe.execute(new SubscribeCommand(who, "task:t_9")),
    ).toThrow(TargetTaskNotFoundError);
    expect(w.subscriptions.state(who)).toBeNull();
  });

  it("follows without the check when unchecked, still normalizing", () => {
    const w = world();
    const sub = w.subscribe.execute(
      new SubscribeCommand(who, " t_9 ", "all", true),
    );
    expect(sub).toMatchObject({ target: "task:t_9", level: "all" });
    expect(w.followed()).toEqual(["task:t_9"]);
  });
});
