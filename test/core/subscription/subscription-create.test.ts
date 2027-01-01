import { describe, expect, it } from "vitest";
import { ClaimSubscriptionsCommand } from "../../../src/core/subscription/commands/claim-subscriptions/claim-subscriptions.command.ts";
import { SubscribeCommand } from "../../../src/core/subscription/commands/subscribe/subscribe.command.ts";
import { Subscription } from "../../../src/core/subscription/domain/model/subscription.ts";
import { who, world } from "./setup.ts";

const FIRST = "2030-05-01T10:00:00.000Z";
const LATER = "2030-05-02T10:00:00.000Z";

const at = (iso: string) => {
  const w = world();
  w.task("t_1");
  w.clock.time = Date.parse(iso);
  return w;
};

describe("Subscription.create", () => {
  it("makes a subscription created at the given time", () => {
    expect(
      Subscription.create({ target: "task:t_1", level: "all", at: FIRST }),
    ).toEqual({ target: "task:t_1", level: "all", createdAt: FIRST });
  });
});

describe("the creation time of a subscription", () => {
  it("is the clock's when subscribing", () => {
    const w = at(FIRST);
    const sub = w.subscribe.execute(new SubscribeCommand(who, "t_1"));
    expect(sub.createdAt).toBe(FIRST);
    expect(w.subscriptions.list(who)).toEqual([sub]);
  });

  it("is the clock's when claiming", () => {
    const w = at(FIRST);
    w.claimSubscriptions.execute(
      new ClaimSubscriptionsCommand(who, {
        subscribe: [{ target: "t_1" }],
        unsubscribe: [],
      }),
    );
    expect(w.subscriptions.list(who)).toMatchObject([{ createdAt: FIRST }]);
  });

  it("stays the first one when subscribing again, which replaces the level", () => {
    const w = at(FIRST);
    w.subscribe.execute(new SubscribeCommand(who, "t_1"));
    w.clock.time = Date.parse(LATER);
    const again = w.subscribe.execute(new SubscribeCommand(who, "t_1", "all"));
    const expected = { target: "task:t_1", level: "all", createdAt: FIRST };
    expect(again).toEqual(expected);
    expect(w.subscriptions.list(who)).toEqual([expected]);
  });
});
