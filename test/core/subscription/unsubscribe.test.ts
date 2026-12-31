import { describe, expect, it } from "vitest";
import { UnsubscribeCommand } from "../../../src/core/subscription/commands/unsubscribe/unsubscribe.command.ts";
import { TargetTaskNotFoundError } from "../../../src/core/subscription/domain/errors/target-task-not-found.error.ts";
import { who, world } from "./setup.ts";

describe("Unsubscribe", () => {
  it("drops the normalized target and says whether it was followed", () => {
    const w = world();
    w.task("t_1");
    w.follow("task:t_1");
    const drop = () =>
      w.unsubscribe.execute(new UnsubscribeCommand(who, "t_1"));
    expect(drop()).toBe(true);
    expect(w.followed()).toEqual([]);
    expect(drop()).toBe(false);
  });

  it("refuses a target the caller may not follow, keeping it", () => {
    const w = world();
    w.follow("task:t_9");
    expect(() =>
      w.unsubscribe.execute(new UnsubscribeCommand(who, "task:t_9")),
    ).toThrow(TargetTaskNotFoundError);
    expect(w.followed()).toEqual(["task:t_9"]);
  });
});
