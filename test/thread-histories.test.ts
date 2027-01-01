// The thread list's failed and cancelled flags, as the store answers them, over
// the same histories as the domain rules.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { enqueue } from "./support/messages.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";
import {
  type ThreadHistory,
  threadHistories,
} from "./support/thread-histories.ts";

const tmp = mkdtempSync(join(tmpdir(), "thread-histories-"));
let store: SqliteDatabase;
let files = 0;

afterEach(() => {
  vi.useRealTimers();
  store.close();
});

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const setTime = (iso: string) => vi.setSystemTime(new Date(iso));

/** The queue takes no null reason, so such a row is written to the file. */
function failWithoutError(path: string, id: string, at: string): void {
  const db = new Database(path);
  db.prepare(
    "UPDATE messages SET status = 'failed', last_error = NULL, updated_at = ? WHERE id = ?",
  ).run(at, id);
  db.close();
}

/** Puts the history in a new store and returns its thread. */
function seed(history: ThreadHistory): string {
  const needsFile = history.messages.some(
    (m) => m.status === "failed" && m.lastError === null,
  );
  const path = needsFile ? join(tmp, `${files++}.db`) : ":memory:";
  store = new SqliteDatabase(path);
  vi.useFakeTimers({ toFake: ["Date"] });
  setTime("2026-01-01T10:00:00.000Z");

  let thread = "t1";
  for (const state of history.taskStates) {
    const task = seedTask(store.tasks, {
      agent: "planner",
      requestedBy: "human",
      input: "Survey queue designs",
    });
    thread = task.thread;
    moveTask(store.tasks, task.id, "working");
    if (state === "failed") {
      moveTask(store.tasks, task.id, state, { error: "gave up" });
    } else if (state === "completed") {
      moveTask(store.tasks, task.id, state, { result: "ok" });
    } else {
      throw new Error(`no seed for a ${state} task`);
    }
  }

  const sent = history.messages.map((m) => {
    setTime(m.createdAt);
    const { id } = enqueue(store, {
      thread,
      from: "human",
      to: m.to,
      kind: "tell",
      body: "Hi",
      hops: 0,
    });
    return { ...m, id };
  });
  // Failures first: `claimNext` takes the oldest queued message of an agent.
  for (const m of sent) {
    if (m.status !== "failed") continue;
    setTime(m.updatedAt);
    if (m.lastError === null) failWithoutError(path, m.id, m.updatedAt);
    else store.fail(m.id, m.lastError);
  }
  for (const m of sent) {
    if (m.status !== "done") continue;
    setTime(m.updatedAt);
    if (store.claimNext(m.to)?.id !== m.id) {
      throw new Error(`message ${m.seq} is not the next one for ${m.to}`);
    }
    store.complete(m.id);
  }
  return thread;
}

describe("threads() over the thread histories", () => {
  it.each(threadHistories)("$name", (history) => {
    const thread = seed(history);
    const found = store.threads().find((t) => t.id === thread);
    if (!found) throw new Error(`no thread ${thread}`);
    expect(found.failed).toBe(history.failed);
    expect("cancelled" in found).toBe(history.stopped);
    expect(found.cancelled).toBe(history.stopped ? true : undefined);
  });
});
