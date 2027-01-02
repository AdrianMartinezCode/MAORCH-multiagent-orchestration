// Where a task stands in the runs, read from the run tables.
import { describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteTaskRepository } from "../../../src/adapters/out/sqlite/sqlite-task.repository.ts";
import { SqliteTaskPlaceReader } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-task-place.reader.ts";
import { runRows } from "../../support/run-rows.ts";
import { seedTask } from "../../support/seed-task.ts";

function world() {
  const db = openDatabase(":memory:");
  return { db, rows: runRows(db), places: new SqliteTaskPlaceReader(db) };
}

describe("the place of tasks in the runs", () => {
  it("answers a step with its run, node, execution, item and outcome", () => {
    const { rows, places } = world();
    rows.run("r1", "dev-change", "own");
    rows.step("r1", "build", "t1", { execution: 2, item: 0, outcome: "pass" });
    rows.step("r1", "review", "t2");

    expect(places.placesOf(["t1", "t2", "other"])).toEqual(
      new Map([
        [
          "t1",
          {
            kind: "step",
            run: "r1",
            shape: "dev-change",
            within: [],
            node: "build",
            execution: 2,
            item: 0,
            outcome: "pass",
          },
        ],
        [
          "t2",
          {
            kind: "step",
            run: "r1",
            shape: "dev-change",
            within: [],
            node: "review",
            execution: 1,
          },
        ],
      ]),
    );
  });

  it("names the shapes a nested run is in, the nearest first", () => {
    const { rows, places } = world();
    rows.run("r1", "bug-hunt", "own");
    rows.run("r2", "bug-hunt-package", "own", { parent: "r1" });
    rows.run("r3", "fix-one", "own", { parent: "r2" });
    rows.step("r3", "fix", "t1");

    expect(places.placesOf(["t1"]).get("t1")).toMatchObject({
      shape: "fix-one",
      within: ["bug-hunt-package", "bug-hunt"],
    });
  });

  it("answers an owner with its runs, the newest of its own first", () => {
    const { rows, places } = world();
    rows.run("r1", "spec-review", "own", { at: 1 });
    rows.run("r2", "dev-change", "own", { at: 2 });
    rows.run("r3", "inner", "own", { at: 3, parent: "r2" });

    expect(places.placesOf(["own"]).get("own")).toEqual({
      kind: "owner",
      runs: [
        { run: "r2", shape: "dev-change" },
        { run: "r1", shape: "spec-review" },
        { run: "r3", shape: "inner" },
      ],
    });
  });

  it("takes a task that is a step and owns a run as the step", () => {
    const { rows, places } = world();
    rows.run("r1", "dev-change", "own");
    rows.step("r1", "build", "t1");
    rows.run("r2", "quick-change", "t1");

    expect(places.placesOf(["t1"]).get("t1")?.kind).toBe("step");
  });

  it("answers nothing for no tasks", () => {
    expect(world().places.placesOf([]).size).toBe(0);
  });
});

const day = (n: number) => `2027-01-0${n}T00:00:00.000Z`;

/** Tasks of one thread, created on the given days, in the order written. */
function threads() {
  const { db, ...rest } = world();
  const tasks = new SqliteTaskRepository(db);
  const move = db.prepare(
    "UPDATE tasks SET thread = ?, created_at = ? WHERE id = ?",
  );
  const task = (id: string, thread: string, created: number) => {
    seedTask(tasks, { id, agent: "lead", requestedBy: "human", input: "work" });
    move.run(thread, day(created), id);
  };
  return { ...rest, task };
}

describe("the owner task of a thread", () => {
  it("is the newest of its tasks that own a run", () => {
    const { rows, places, task } = threads();
    // Written newest first: the creation time decides, not the order of rows.
    task("t_plain", "one", 4);
    task("t_new", "one", 3);
    task("t_old", "one", 2);
    task("t_other", "two", 1);
    rows.run("r1", "dev-change", "t_old");
    rows.run("r2", "quick-change", "t_new");
    rows.run("r3", "bug-hunt", "t_other");

    expect(places.ownersIn(["one", "two"])).toEqual(
      new Map([
        ["one", { task: "t_new", createdAt: day(3) }],
        ["two", { task: "t_other", createdAt: day(1) }],
      ]),
    );
  });

  it("is absent for a thread with no run, an unknown one and none asked", () => {
    const { rows, places, task } = threads();
    task("t_plain", "one", 1);
    task("t_owner", "two", 2);
    rows.run("r1", "dev-change", "t_owner");

    expect(places.ownersIn(["one", "unknown"]).size).toBe(0);
    expect(places.ownersIn([]).size).toBe(0);
  });
});
