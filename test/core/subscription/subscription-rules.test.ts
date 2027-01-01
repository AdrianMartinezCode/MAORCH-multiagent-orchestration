import { describe, expect, it } from "vitest";
import { Subscription } from "../../../src/core/subscription/domain/model/subscription.ts";
import { aTask } from "../fakes/a-task.ts";

const chain = [
  aTask({ id: "t_2", requestedBy: "worker" }),
  aTask({ id: "t_1", requestedBy: "external:term" }),
];

describe("Subscription.taskIdOf", () => {
  it("is the id of a task target", () => {
    expect(Subscription.taskIdOf("task:t_1")).toBe("t_1");
  });

  it.each(["agent:worker", "thread:th_1", "task:", "garbage", ""])(
    "is null for %j",
    (target) => {
      expect(Subscription.taskIdOf(target)).toBeNull();
    },
  );
});

describe("Subscription.mayRead", () => {
  it("lets the creator of the task, or of one above it, read", () => {
    expect(Subscription.mayRead("worker", chain)).toBe(true);
    expect(Subscription.mayRead("external:term", chain)).toBe(true);
  });

  it("refuses another caller, and an empty chain", () => {
    expect(Subscription.mayRead("external:other", chain)).toBe(false);
    expect(Subscription.mayRead("external:term", [])).toBe(false);
  });
});

describe("Subscription.covers", () => {
  it("is false for a bad target", () => {
    expect(Subscription.covers("garbage", chain)).toBe(false);
    expect(Subscription.covers("task:", chain)).toBe(false);
  });
});
