import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { defaultsWorld, named, outerOn } from "./support/default-shapes.ts";
import {
  by,
  content,
  endRenamed,
  human,
  nesting,
} from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";

describe("syncing the default shapes", () => {
  let w: ReturnType<typeof defaultsWorld>;
  beforeEach(() => {
    w = defaultsWorld();
  });
  afterEach(() => w.files.dispose());

  const changes = () =>
    Object.fromEntries(w.run().defaults.map((d) => [d.name, d.changes]));

  it("stores a new file as version 1 of an active global shape of maorch", () => {
    w.files.write("review-loop");

    expect(w.run()).toEqual({
      defaults: [
        {
          name: "review-loop",
          version: 1,
          status: "active",
          system: false,
          changes: ["added"],
        },
      ],
      problems: [],
    });
    expect(w.shapes.list()).toMatchObject([
      {
        name: "review-loop",
        scope: "global",
        lifetime: "persistent",
        status: "active",
        version: 1,
        origin: { kind: "maorch", id: "maorch" },
      },
    ]);
  });

  it("stores the next version of a changed file", () => {
    w.files.write("review-loop");
    w.run();
    w.files.write("review-loop", content({ title: "Better loop" }));

    expect(w.run().defaults).toMatchObject([
      { version: 2, changes: ["new version"] },
    ]);
    expect(w.stored("review-loop")).toMatchObject({ title: "Better loop" });
  });

  it("changes nothing on a second run", () => {
    w.files.write("review-loop");
    w.run();
    const before = w.shapes.list();

    expect(changes()).toEqual({ "review-loop": [] });
    expect(w.shapes.list()).toEqual(before);
  });

  it("changes nothing for a file whose layout and key order alone differ", () => {
    w.files.write("review-loop");
    w.run();
    const reversed = Object.fromEntries(Object.entries(content()).reverse());
    w.files.raw(
      "review-loop.json",
      JSON.stringify({ shape: reversed }, null, 4),
    );

    expect(changes()).toEqual({ "review-loop": [] });
    expect(w.stored("review-loop")?.version).toBe(1);
  });

  it("changes only the flag of the shape when only system changes", () => {
    w.files.write("review-loop");
    w.run();

    w.files.write("review-loop", content(), { system: true });
    expect(w.run().defaults).toMatchObject([
      { version: 1, system: true, changes: ["system on"] },
    ]);
    expect(w.stored("review-loop")?.system).toBe(true);

    w.files.write("review-loop", content(), { system: false });
    expect(w.run().defaults).toMatchObject([
      { version: 1, system: false, changes: ["system off"] },
    ]);
    expect(w.stored("review-loop")?.system).toBeFalsy();
  });

  it("archives the shape of a file that is gone", () => {
    w.files.write("review-loop");
    w.run();
    w.files.remove("review-loop");

    expect(changes()).toEqual({ "review-loop": ["archived"] });
    expect(w.stored("review-loop")?.status).toBe("archived");
  });

  it("restores the shape of a file that is back, with a new version if changed", () => {
    w.files.write("review-loop");
    w.run();
    w.files.remove("review-loop");
    w.run();
    w.files.write("review-loop");
    expect(changes()).toEqual({ "review-loop": ["restored"] });

    w.files.remove("review-loop");
    w.run();
    w.files.write("review-loop", content({ title: "Better loop" }));
    const [back] = w.run().defaults;

    expect(back).toMatchObject({ version: 2, status: "active" });
    expect(back?.changes).toHaveLength(2);
    expect(back?.changes).toEqual(
      expect.arrayContaining(["restored", "new version"]),
    );
  });

  it("stores defaults that nest defaults, whatever their order", () => {
    w.files.write("a-outer", nesting("z-inner", { name: "a-outer" }));
    w.files.write("b-outer", nesting("global:z-inner", { name: "b-outer" }));
    w.files.write("z-inner");

    expect(w.run().problems).toEqual([]);
    expect(w.shapes.list().map((s) => s.name)).toEqual([
      "a-outer",
      "b-outer",
      "z-inner",
    ]);
  });

  it("takes in two that change together and neither passes alone", () => {
    w.files.write("review-loop");
    w.files.write("outer-flow", outerOn("done"));
    w.run();
    w.files.write("review-loop", endRenamed());
    w.files.write("outer-flow", outerOn("finished"));

    const synced = w.run();

    expect(synced.problems).toEqual([]);
    expect(synced.defaults).toMatchObject([
      { name: "outer-flow", version: 2 },
      { name: "review-loop", version: 2 },
    ]);
  });

  it("does not let a default nest a shape that is no default", () => {
    w.define.execute(
      new DefineShapeCommand(by(human), content(), "persistent"),
    );
    w.files.write("outer-flow", outerOn("done"));

    expect(named(w.run().problems)).toEqual(["outer-flow"]);
    expect(w.stored("outer-flow")).toBeUndefined();
  });

  it("ends the reason of one that fails its checks in one period", () => {
    w.files.write("review-loop");
    w.files.write("outer-flow", outerOn("nowhere"));

    const [left] = w.run().problems;

    expect(left?.problem).toContain("`outer-flow` is left as it was");
    expect(left?.problem).not.toMatch(/\.\./);
  });

  it("reports a broken default and those that nest a broken or missing one", () => {
    w.files.raw("broken.json", "{");
    w.files.write("on-broken", nesting("broken", { name: "on-broken" }));
    w.files.write("on-that", nesting("on-broken", { name: "on-that" }));
    w.files.write("on-missing", nesting("nowhere", { name: "on-missing" }));
    w.files.write("sound");

    const synced = w.run();

    expect(named(synced.problems)).toEqual([
      "broken",
      "on-broken",
      "on-missing",
      "on-that",
    ]);
    expect(w.shapes.list().map((s) => s.name)).toEqual(["sound"]);
  });

  it("leaves the stored version of a file that broke in use", () => {
    w.files.write("review-loop");
    w.run();
    w.files.raw("review-loop.json", "{");

    expect(named(w.run().problems)).toEqual(["review-loop"]);
    expect(w.stored("review-loop")).toMatchObject({
      version: 1,
      status: "active",
    });
  });

  it("archives a default that nests one that is off", () => {
    w.shapes.setSwitch("review-loop", false);
    w.files.write("review-loop");
    w.files.write("outer-flow", outerOn("done"));
    w.files.write("top-flow", nesting("outer-flow", { name: "top-flow" }));

    expect(w.run().problems).toEqual([]);
    expect(w.stored("outer-flow")?.status).toBe("archived");
    expect(w.stored("top-flow")?.status).toBe("archived");
  });

  it("stores a version that breaks a user's shape, and names that shape once", () => {
    w.files.write("review-loop");
    w.run();
    w.define.execute(
      new DefineShapeCommand(by(human), nesting("review-loop"), "persistent"),
    );
    w.files.write("review-loop", endRenamed());

    const synced = w.run();

    expect(synced.defaults).toMatchObject([{ version: 2 }]);
    expect(synced.problems.map((p) => p.name)).toEqual(["outer-flow"]);
    expect(w.run().problems).toEqual([]);
  });

  it.each(["human", "agent"] as const)(
    "reports and skips a default whose name a shape of the %s has",
    (kind) => {
      w.shapes.add(persistent({ origin: { kind, id: "builder" } }));
      const before = w.shapes.list();
      w.files.write("review-loop");

      const synced = w.run();

      expect(synced.defaults).toEqual([]);
      expect(named(synced.problems)).toEqual(["review-loop"]);
      expect(synced.problems[0]?.problem).toMatch(/default off/);
      expect(synced.problems[0]?.problem).toMatch(/another name/);
      expect(w.shapes.list()).toEqual(before);
    },
  );
});
