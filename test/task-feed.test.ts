import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MILESTONES,
  pluginMarks,
} from "../src/core/task/domain/model/task-event.ts";
import { milestoneLine } from "../src/core/task/domain/model/task-milestone.ts";
import {
  clampWait,
  MAX_WAIT_SECONDS,
} from "../src/core/task/domain/model/task-wait.ts";
import { Harness } from "./harness.ts";
import { seedTask } from "./support/seed-task.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

describe("clampWait", () => {
  it("keeps a wait between 0 and the maximum, with a fallback", () => {
    expect(MAX_WAIT_SECONDS).toBe(30);
    expect(clampWait(undefined, 7)).toBe(7);
    expect(clampWait(99, 7)).toBe(30);
    expect(clampWait(-1, 7)).toBe(0);
  });
});

describe("pluginMarks", () => {
  type Event = Parameters<typeof pluginMarks>[0][number];

  it("collects landed checkouts and registered plugins", () => {
    expect(pluginMarks([], [])).toEqual({});
    expect(
      pluginMarks(
        [{ data: { checkout: "/c" } } as unknown as Event],
        [{ data: { plugin: "p" } } as unknown as Event],
      ),
    ).toEqual({ landedCheckouts: ["/c"], registeredPlugins: ["p"] });
  });
});

describe("task feed lines for a timed-out run", () => {
  const timeout = (count: number, resumed?: boolean) => {
    const task = seedTask(h.store.tasks, {
      id: "t_0000feed",
      agent: "writer",
      requestedBy: "external:term",
      input: "x",
    });
    const event = h.store.tasks.append(task.id, "run.timeout", {
      messageId: "m1",
      agent: "writer",
      error: "claude timed out after 900000 ms",
      count,
      ...(resumed !== undefined && { resumed }),
    });
    return milestoneLine(task, event);
  };

  it("the first timeout reads as resumed once", () => {
    expect(timeout(1)).toBe(
      "[writer · t_0000feed] timed out, resumed once: claude timed out after 900000 ms",
    );
  });

  it("a first timeout that was not resumed does not read as resumed", () => {
    expect(timeout(1, false)).toBe(
      "[writer · t_0000feed] timed out, no attempts left: claude timed out after 900000 ms",
    );
  });

  it("the second timeout reads as timed out again", () => {
    expect(timeout(2)).toBe(
      "[writer · t_0000feed] timed out again: claude timed out after 900000 ms",
    );
  });

  it("run.timeout is a milestone outside watchers get", () => {
    expect(MILESTONES).toContain("run.timeout");
  });
});

describe("task feed lines for a stalled run", () => {
  const stalled = (resumed: boolean) => {
    const task = seedTask(h.store.tasks, {
      id: "t_0000feed",
      agent: "writer",
      requestedBy: "external:term",
      input: "x",
    });
    const event = h.store.tasks.append(task.id, "run.stalled", {
      messageId: "m1",
      agent: "writer",
      kind: "silent",
      error: "no progress for 21 min",
      minutes: 21,
      resumed,
    });
    return milestoneLine(task, event);
  };

  it("a stall that was resumed reads as resumed once", () => {
    expect(stalled(true)).toMatch(
      /^\[writer · t_0000feed\] stalled, resumed once: /,
    );
  });

  it("a stall that was not resumed reads as stalled", () => {
    expect(stalled(false)).toMatch(/^\[writer · t_0000feed\] stalled: /);
  });
});
