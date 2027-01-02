import { expect, it } from "vitest";
import type { ActiveMessage } from "../../../src/core/message/domain/model/message.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import {
  mayResume,
  resumesUsed,
  stalledError,
  stalledResumedBody,
  stalledWork,
} from "../../../src/core/task/domain/model/task-stall.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aTask } from "../fakes/a-task.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";

const MIN = 60_000;
const now = Date.parse("2026-01-01T12:00:00.000Z");
const ago = (minutes: number) => now - minutes * MIN;

const active = (
  over: Partial<ActiveMessage> = {},
  minutes = 21,
): ActiveMessage => ({
  ...aMessage(),
  updatedAt: new Date(ago(minutes)).toISOString(),
  ...over,
});
const claimed = (over: Partial<ActiveMessage> = {}, minutes = 21) =>
  active({ status: "claimed", ...over }, minutes);

const task = aTask();

const find = (
  rows: { message: ActiveMessage; task: Task | null }[],
  over: {
    beats?: Map<string, number>;
    freeSlots?: boolean;
    holding?: boolean;
  } = {},
) =>
  stalledWork({
    active: rows.map((row) => ({
      ...row,
      lastBeat: over.beats?.get(row.message.id),
    })),
    nowMs: now,
    stallMs: 20 * MIN,
    freeSlots: over.freeSlots ?? true,
    holding: over.holding ?? false,
  });

it("finds a claimed message silent since its last beat", () => {
  const message = claimed({}, 60);
  const beats = new Map([["m1", ago(25.5)]]);
  expect(find([{ message, task }], { beats })).toStrictEqual([
    { message, task, kind: "silent", minutes: 25 },
  ]);
});

it("leaves a claimed message with a recent beat alone", () => {
  const beats = new Map([["m1", ago(20)]]);
  expect(find([{ message: claimed({}, 60), task }], { beats })).toEqual([]);
});

it("measures an orphaned claim from its last update", () => {
  const message = claimed({}, 22);
  expect(find([{ message, task }])).toStrictEqual([
    { message, task, kind: "silent", minutes: 22 },
  ]);
});

it("finds a silent message even while holding with no free slot", () => {
  const rows = [{ message: claimed(), task }];
  expect(find(rows, { holding: true, freeSlots: false })).toHaveLength(1);
});

it("finds a message queued past the limit unclaimed", () => {
  const message = active();
  expect(find([{ message, task }])).toStrictEqual([
    { message, task, kind: "unclaimed", minutes: 21 },
  ]);
});

it("leaves a message queued for the limit or less alone", () => {
  expect(find([{ message: active({}, 20), task }])).toEqual([]);
});

it.each([
  ["while holding", { holding: true }],
  ["with no free slot", { freeSlots: false }],
])("finds nothing unclaimed %s", (_when, over) => {
  expect(find([{ message: active(), task }], over)).toEqual([]);
});

it("finds nothing unclaimed while the agent has a claimed message", () => {
  const rows = [
    { message: claimed({ id: "m2" }, 1), task: null },
    { message: active(), task },
  ];
  expect(find(rows)).toEqual([]);
});

it.each([
  ["no task", null],
  ["a task that is not working", aTask({ state: "submitted" })],
])("leaves the messages of %s alone", (_what, other) => {
  const rows = [
    { message: claimed(), task: other },
    { message: active({ id: "m2", to: "idle" }), task: other },
  ];
  expect(find(rows)).toEqual([]);
});

const timeout = (data: Record<string, unknown> = {}) =>
  aTaskEvent({ type: "run.timeout", data });
const stall = (resumed: boolean) =>
  aTaskEvent({ type: "run.stalled", data: { resumed } });

it("counts timeouts as resumes unless marked not resumed", () => {
  const events = [timeout(), timeout({ resumed: true })];
  expect(resumesUsed([...events, timeout({ resumed: false })])).toBe(2);
});

it("counts only the stalls that resumed", () => {
  expect(resumesUsed([stall(true), stall(false), aTaskEvent()])).toBe(1);
});

it("resumes a silent message with attempts left and no resume used", () => {
  expect(mayResume("silent", 1, 3, [])).toBe(true);
});

it.each([
  ["timeout", timeout()],
  ["stall", stall(true)],
])("does not resume a second time after a %s", (_what, event) => {
  expect(mayResume("silent", 1, 3, [event])).toBe(false);
});

it("never resumes an unclaimed message", () => {
  expect(mayResume("unclaimed", 0, 3, [])).toBe(false);
});

it("does not resume a message on its last attempt", () => {
  expect(mayResume("silent", 3, 3, [])).toBe(false);
});

it("words the error of each kind of stall", () => {
  expect(stalledError("silent", 21)).toBe("no progress for 21 min");
  expect(stalledError("unclaimed", 22)).toBe(
    "queued 22 min without being claimed",
  );
});

it("words what the caller reads when its task was resumed", () => {
  expect(stalledResumedBody(task, "no progress for 21 min")).toBe(
    "Task t_1 (worker) stalled (no progress for 21 min) and was resumed once. Nothing to do; it fails if it stalls again.",
  );
});
