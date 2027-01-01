import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { seedTask } from "./support/seed-task.ts";

let dir: string;
let path: string;
let store: SqliteDatabase;
let unit: SqliteUnitOfWork;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "unit-of-work-test-"));
  path = join(dir, "agents.db");
  store = new SqliteDatabase(path);
  unit = new SqliteUnitOfWork(store);
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const newTask = (input: string) =>
  seedTask(store.tasks, {
    agent: "researcher",
    requestedBy: "external:term",
    input,
  });

const inputs = () =>
  store.tasks
    .list()
    .map((t) => t.input)
    .sort();

describe("SqliteUnitOfWork", () => {
  it("returns what the work returns and commits its writes", () => {
    const made = unit.run(() => [newTask("a"), newTask("b")]);
    expect(made.map((t) => t.input)).toEqual(["a", "b"]);
    store.close();
    store = new SqliteDatabase(path);
    expect(inputs()).toEqual(["a", "b"]);
  });

  it("rolls back every write on a throw and propagates the same error", () => {
    const boom = new Error("boom");
    let caught: unknown;
    let id = "";
    try {
      unit.run(() => {
        id = newTask("a").id;
        newTask("b");
        throw boom;
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBe(boom);
    expect(inputs()).toEqual([]);
    expect(store.tasks.events(id)).toEqual([]);
  });

  it("rolls back only the inner writes when an inner throw is caught", () => {
    unit.run(() => {
      newTask("before");
      expect(() =>
        unit.run(() => {
          newTask("inner");
          throw new Error("inner failed");
        }),
      ).toThrow("inner failed");
      newTask("after");
    });
    expect(inputs()).toEqual(["after", "before"]);
  });

  it("rolls back a successful inner run when the outer one throws", () => {
    expect(() =>
      unit.run(() => {
        unit.run(() => newTask("inner"));
        throw new Error("outer failed");
      }),
    ).toThrow("outer failed");
    expect(inputs()).toEqual([]);
  });
});
