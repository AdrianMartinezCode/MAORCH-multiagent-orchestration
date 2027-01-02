import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { defaultsWorld, named } from "./support/default-shapes.ts";
import {
  builder,
  by,
  content,
  human,
  nesting,
  refusal,
  told,
} from "./support/shape-use-cases.ts";

describe("switching the default shapes", () => {
  let w: ReturnType<typeof defaultsWorld>;
  beforeEach(() => {
    w = defaultsWorld();
    w.files.write("review-loop");
  });
  afterEach(() => w.files.dispose());

  const status = (name: string) => w.stored(name)?.status;

  it("archives a default switched off and restores it switched on", () => {
    w.run();

    expect(w.turn("review-loop", false)).toMatchObject({
      name: "review-loop",
      on: false,
      kept: [],
      system: [],
      sync: { defaults: [{ status: "archived", changes: ["archived"] }] },
    });
    expect(status("review-loop")).toBe("archived");
    expect(w.turn("review-loop", true)).toMatchObject({
      on: true,
      sync: { defaults: [{ status: "active", changes: ["restored"] }] },
    });
  });

  it("stores a new default that is off as an archived version 1", () => {
    const { sync } = w.turn("review-loop", false);

    expect(sync.defaults).toMatchObject([{ version: 1, status: "archived" }]);
    expect(sync.defaults[0]?.changes).toContain("added");
  });

  it("switches all off, but leaves the system ones active and lists them", () => {
    w.files.write("starter", content({ name: "starter" }), { system: true });
    w.run();

    const switched = w.turn(null, false);

    expect(switched).toMatchObject({ name: null, system: ["starter"] });
    expect(status("review-loop")).toBe("archived");
    expect(status("starter")).toBe("active");
  });

  it("says that a system default switched off by name stays active", () => {
    w.files.write("starter", content({ name: "starter" }), { system: true });
    w.run();

    expect(w.turn("starter", false).system).toEqual(["starter"]);
    expect(status("starter")).toBe("active");
  });

  it.each([
    ["before", ["review-loop", null]],
    ["after", [null, "review-loop"]],
  ])("lets a switch by name made %s the one for all win", (_, order) => {
    w.run();

    for (const name of order) w.turn(name, name !== null);

    expect(status("review-loop")).toBe("active");
  });

  it("lists those whose own setting differs when all are switched", () => {
    w.files.write("other");
    w.turn("review-loop", true);
    w.turn("other", false);

    expect(w.turn(null, false).kept).toEqual([
      { name: "review-loop", on: true },
    ]);
    expect(w.turn(null, true).kept).toEqual([{ name: "other", on: false }]);
  });

  it("switches off a default that a user's shape nests, and names that shape", () => {
    w.run();
    w.define.execute(
      new DefineShapeCommand(by(human), nesting("review-loop"), "persistent"),
    );

    const { sync } = w.turn("review-loop", false);

    expect(status("review-loop")).toBe("archived");
    expect(named(sync.problems)).toEqual(["outer-flow"]);
  });

  it("stores the new version of a default that is off, and leaves it archived", () => {
    w.turn("review-loop", false);
    w.files.write("review-loop", content({ title: "Better loop" }));

    expect(w.run().defaults).toMatchObject([
      { version: 2, status: "archived", changes: ["new version"] },
    ]);
  });

  it("refuses anyone but the human", () => {
    refusal(() => w.turn("review-loop", false, builder));

    expect(w.shapes.switches()).toEqual({ all: true, named: new Map() });
  });

  it("refuses an unknown name and lists the defaults", () => {
    w.files.write("other");

    const problems = refusal(() => w.turn("nowhere", false));

    expect(told(problems)).toContain("review-loop");
    expect(told(problems)).toContain("other");
    expect(w.shapes.switches().named.size).toBe(0);
  });
});
