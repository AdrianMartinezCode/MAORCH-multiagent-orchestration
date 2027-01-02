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

const followed = Subscription.create({
  target: "task:t_1",
  level: "actionable",
  at: "2030-01-01T00:00:00.000Z",
});

describe("Subscription.startAt", () => {
  const state = { taskCursor: 5, told: ["a1"] };

  it("starts a new session at the cursor with nothing told", () => {
    expect(Subscription.startAt(null, [], 7)).toEqual({
      taskCursor: 7,
      told: [],
    });
  });

  it("restarts a session that follows nothing, never going back", () => {
    expect(Subscription.startAt(state, [], 9)).toEqual({
      taskCursor: 9,
      told: ["a1"],
    });
    expect(Subscription.startAt(state, [], 2)).toEqual(state);
  });

  it("keeps what is stored for a session that follows something", () => {
    expect(Subscription.startAt(state, [followed], 9)).toBeNull();
  });
});

describe("Subscription.repeated", () => {
  const asked = Subscription.create({
    target: "task:t_1",
    level: "all",
    at: "2030-01-02T00:00:00.000Z",
  });

  it("keeps the age of a followed target and takes the new level", () => {
    const again = Subscription.repeated([followed], asked);
    expect(again).toEqual({ ...followed, level: "all" });
    expect(Object.keys(again)).toEqual(["target", "level", "createdAt"]);
  });

  it("is what was asked for a target not followed yet", () => {
    const other = { ...followed, target: "task:t_2" };
    expect(Subscription.repeated([other], asked)).toEqual(asked);
  });
});

describe("Subscription.covers", () => {
  it("is false for a bad target", () => {
    expect(Subscription.covers("garbage", chain)).toBe(false);
    expect(Subscription.covers("task:", chain)).toBe(false);
  });
});
