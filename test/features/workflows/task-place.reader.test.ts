// Where a task stands in the runs, read from the run tables.
import { describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteTaskPlaceReader } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-task-place.reader.ts";
import { runRows } from "../../support/run-rows.ts";

function world() {
  const db = openDatabase(":memory:");
  return { rows: runRows(db), places: new SqliteTaskPlaceReader(db) };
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
