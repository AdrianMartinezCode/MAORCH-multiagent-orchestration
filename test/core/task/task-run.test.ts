import { describe, expect, it } from "vitest";
import {
  stoppedRun,
  threadBusy,
} from "../../../src/core/task/domain/model/task-run.ts";

type Run = Parameters<typeof stoppedRun>[0];

/** A first timeout of a message that stays queued with attempts left. */
const run = (over: Partial<Run> = {}) =>
  stoppedRun({
    status: "released",
    timedOut: true,
    earlierTimeouts: 0,
    stored: { status: "queued", attempts: 1 },
    maxAttempts: 3,
    ...over,
  });

const last = { status: "queued", attempts: 3 } as const;

describe("threadBusy", () => {
  it("is busy while a message is queued or claimed", () => {
    expect(threadBusy([{ status: "done" }, { status: "queued" }])).toBe(true);
    expect(threadBusy([{ status: "claimed" }])).toBe(true);
  });

  it("is not busy once every message is over", () => {
    expect(threadBusy([])).toBe(false);
    expect(threadBusy([{ status: "done" }, { status: "failed" }])).toBe(false);
  });
});

describe("stoppedRun", () => {
  it("resumes a first timeout", () => {
    expect(run()).toEqual({
      timeouts: 1,
      resumed: true,
      failMessage: false,
      failTask: false,
    });
  });

  it("fails the message instead of resuming on the last attempt", () => {
    expect(run({ stored: last })).toEqual({
      timeouts: 1,
      resumed: false,
      failMessage: true,
      failTask: false,
    });
  });

  it("fails the task on the second timeout, even with attempts left", () => {
    expect(run({ earlierTimeouts: 1 })).toEqual({
      timeouts: 2,
      resumed: false,
      failMessage: true,
      failTask: true,
    });
  });

  it("fails a released message that was not timed out only on the last attempt", () => {
    const none = { timeouts: 0, resumed: false, failTask: false };
    const released = { timedOut: false, earlierTimeouts: 1 };
    expect(run(released)).toEqual({ ...none, failMessage: false });
    expect(run({ ...released, stored: last })).toEqual({
      ...none,
      failMessage: true,
    });
  });

  it("counts no timeout for a turn that was not released", () => {
    const none = {
      timeouts: 0,
      resumed: false,
      failMessage: false,
      failTask: false,
    };
    expect(run({ status: "failed", stored: last })).toEqual(none);
    expect(run({ status: "cancelled", earlierTimeouts: 1 })).toEqual(none);
  });

  it("neither resumes nor fails a message that is no longer queued", () => {
    const left = { resumed: false, failMessage: false };
    expect(run({ stored: null })).toEqual({
      ...left,
      timeouts: 1,
      failTask: false,
    });
    const failed = { status: "failed", attempts: 3 } as const;
    expect(run({ stored: failed, earlierTimeouts: 1 })).toEqual({
      ...left,
      timeouts: 2,
      failTask: true,
    });
  });
});
