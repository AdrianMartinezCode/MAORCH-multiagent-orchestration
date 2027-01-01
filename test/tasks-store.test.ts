import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { Task } from "../src/core/task/domain/model/task.ts";
import { TASK_STATES } from "../src/core/task/domain/model/task-state.ts";
import { seedTask } from "./support/seed-task.ts";

let dir: string;
let path: string;
let store: SqliteDatabase;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tasks-test-"));
  path = join(dir, "agents.db");
  store = new SqliteDatabase(path);
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const newTask = () =>
  seedTask(store.tasks, {
    agent: "researcher",
    requestedBy: "external:term",
    input: "compare X and Y",
  });

describe("task state machine", () => {
  it("allows only A2A moves and never leaves a final state", () => {
    const allowed = TASK_STATES.flatMap((from) =>
      TASK_STATES.filter((to) => Task.canMove(from, to)).map(
        (to) => `${from}>${to}`,
      ),
    );
    expect(allowed).toEqual([
      "submitted>working",
      "submitted>failed",
      "submitted>canceled",
      "working>input-required",
      "working>completed",
      "working>failed",
      "working>canceled",
      "input-required>working",
      "input-required>failed",
      "input-required>canceled",
    ]);
  });
});

describe("SqliteTaskRepository", () => {
  it("keeps a task's cost and events across a reopen", () => {
    const a = newTask();
    store.tasks.addCost(a.id, 0.25);
    store.tasks.addCost(a.id, 0.5);
    store.close();
    store = new SqliteDatabase(path);
    expect(store.tasks.get(a.id)?.costUsd).toBe(0.75);
    expect(store.tasks.events(a.id)).toHaveLength(1);
  });
});
