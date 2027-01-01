// Message histories of one thread with what the thread list says about them.
// The domain rules and the SQL store are both checked against this one table.
import type { Task } from "../../src/core/task/domain/model/task.ts";

/** The reason a message the human stopped is failed with (ADR 0058). */
const STOPPED = "cancelled by the human";

/** Minute `n` of the histories' hour. */
const at = (n: number) => `2026-01-01T10:${String(n).padStart(2, "0")}:00.000Z`;

export type HistoryMessage = {
  /** Its place in the thread: 1 for the first, and the array's order. */
  seq: number;
  to: string;
  createdAt: string;
} & (
  | { status: "queued" }
  | { status: "done"; updatedAt: string }
  | { status: "failed"; updatedAt: string; lastError: string | null }
);

export type ThreadHistory = {
  name: string;
  /** States of the thread's tasks; at most one, as a task has its own thread. */
  taskStates: Task["state"][];
  messages: HistoryMessage[];
  failed: boolean;
  stopped: boolean;
};

const done = (
  seq: number,
  to: string,
  created: number,
  ended: number,
): HistoryMessage => ({
  seq,
  to,
  createdAt: at(created),
  status: "done",
  updatedAt: at(ended),
});

const failed = (
  seq: number,
  to: string,
  created: number,
  ended: number,
  lastError: string | null = "boom",
): HistoryMessage => ({
  seq,
  to,
  createdAt: at(created),
  status: "failed",
  updatedAt: at(ended),
  lastError,
});

const stopped = (seq: number, to: string, created: number, ended: number) =>
  failed(seq, to, created, ended, STOPPED);

const queued = (seq: number, to: string, created: number): HistoryMessage => ({
  seq,
  to,
  createdAt: at(created),
  status: "queued",
});

const row = (
  name: string,
  expected: { failed: boolean; stopped: boolean },
  messages: HistoryMessage[],
  taskStates: Task["state"][] = [],
): ThreadHistory => ({ name, taskStates, messages, ...expected });

const OK = { failed: false, stopped: false };
const FAILED = { failed: true, stopped: false };
const STOP = { failed: false, stopped: true };
const BOTH = { failed: true, stopped: true };

export const threadHistories: ThreadHistory[] = [
  row("every message done", OK, [done(1, "planner", 0, 1)]),
  row("a message failed and nothing since", FAILED, [
    failed(1, "planner", 0, 1),
  ]),
  row("failed, then done by the same agent", OK, [
    failed(1, "planner", 0, 1),
    done(2, "planner", 2, 3),
  ]),
  row("failed, then done by another agent", FAILED, [
    failed(1, "planner", 0, 1),
    done(2, "writer", 2, 3),
  ]),
  row("done by the same agent before the failure", FAILED, [
    done(1, "planner", 0, 1),
    failed(2, "planner", 2, 3),
  ]),
  row("a later message done before the earlier one failed", OK, [
    failed(1, "planner", 0, 5),
    done(2, "planner", 1, 3),
  ]),
  row("failed with no last error", FAILED, [failed(1, "planner", 0, 1, null)]),
  row(
    "a failed task with no failed message",
    FAILED,
    [done(1, "planner", 0, 1)],
    ["failed"],
  ),
  row(
    "a completed task with no failed message",
    OK,
    [done(1, "planner", 0, 1)],
    ["completed"],
  ),
  row("stopped while queued", STOP, [stopped(1, "planner", 0, 1)]),
  row("a message sent before the stop finishes after it", STOP, [
    stopped(1, "planner", 0, 2),
    done(2, "writer", 1, 3),
  ]),
  row("a message sent at the moment of the stop finishes", STOP, [
    stopped(1, "planner", 0, 2),
    done(2, "writer", 2, 3),
  ]),
  row("stopped, then a message sent after the stop finishes", OK, [
    stopped(1, "planner", 0, 1),
    done(2, "writer", 2, 3),
  ]),
  row("stopped, then a later message still queued", STOP, [
    stopped(1, "planner", 0, 1),
    queued(2, "planner", 2),
  ]),
  row("a real failure and a stop", BOTH, [
    failed(1, "writer", 0, 1),
    stopped(2, "planner", 2, 3),
  ]),
  row("failure and stop, then the failed agent is done after the stop", OK, [
    failed(1, "writer", 0, 1),
    stopped(2, "planner", 2, 3),
    done(3, "writer", 4, 5),
  ]),
  row("failure and stop, then another agent is done after the stop", FAILED, [
    failed(1, "writer", 0, 1),
    stopped(2, "planner", 2, 3),
    done(3, "reviewer", 4, 5),
  ]),
  row(
    "failure and stop, the failed agent's earlier-sent message done after the stop",
    STOP,
    [
      failed(1, "writer", 0, 1),
      stopped(2, "planner", 0, 3),
      done(3, "writer", 2, 4),
    ],
  ),
];
