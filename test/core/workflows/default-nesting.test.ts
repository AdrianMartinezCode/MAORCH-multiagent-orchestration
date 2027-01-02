// What a default nests, and what that does to its being on.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { resolveNested } from "../../../src/features/workflows/domain/model/shape-nesting.ts";
import { CheckShapeQuery } from "../../../src/features/workflows/queries/check-shape/check-shape.query.ts";
import { defaultsWorld, outerOn } from "./support/default-shapes.ts";
import { by, content, human, nesting } from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";

const maorch = { kind: "maorch", id: "maorch" } as const;
const humanOrigin = { kind: "human", id: "human" } as const;

describe("default shapes that nest defaults", () => {
  let w: ReturnType<typeof defaultsWorld>;
  beforeEach(() => {
    w = defaultsWorld();
  });
  afterEach(() => w.files.dispose());

  const results = () =>
    Object.fromEntries(w.run().defaults.map((d) => [d.name, d]));

  /** review-loop <- outer-flow <- top-flow */
  const chain = (top: Record<string, unknown> = {}) => {
    w.files.write("review-loop");
    w.files.write("outer-flow", outerOn("done"));
    w.files.write(
      "top-flow",
      nesting("outer-flow", { name: "top-flow" }),
      top,
    );
  };

  it("keeps on all that a system default nests, and says who needs it", () => {
    chain({ system: true });
    w.files.write("a-flow", nesting("review-loop", { name: "a-flow" }), {
      system: true,
    });
    w.shapes.setSwitch("review-loop", false);
    w.shapes.setSwitch("outer-flow", false);

    const synced = results();

    expect(synced["review-loop"]).toEqual({
      name: "review-loop",
      version: 1,
      status: "active",
      system: false,
      changes: ["added"],
      neededBy: ["a-flow", "top-flow"],
    });
    expect(synced["outer-flow"]).toMatchObject({
      status: "active",
      system: false,
      neededBy: ["top-flow"],
    });
    expect(synced["top-flow"]).toMatchObject({ status: "active" });
    expect(synced["top-flow"]).not.toHaveProperty("neededBy");
    expect(w.stored("review-loop")?.status).toBe("active");
  });

  it("archives what nests a default that is off, and restores it with it", () => {
    chain();
    w.shapes.setSwitch("review-loop", false);

    const added = results();

    expect(added["outer-flow"]).toMatchObject({
      status: "archived",
      offFor: "review-loop",
      changes: ["added"],
    });
    expect(added["top-flow"]).toMatchObject({
      status: "archived",
      offFor: "outer-flow",
    });
    expect(w.stored("top-flow")?.status).toBe("archived");

    w.shapes.setSwitch("review-loop", true);
    const restored = results();

    for (const name of ["outer-flow", "top-flow"]) {
      expect(restored[name]).toMatchObject({
        status: "active",
        changes: ["restored"],
      });
      expect(restored[name]).not.toHaveProperty("offFor");
    }
  });

  it("archives a default that nests one skipped for a shape of the human", () => {
    w.shapes.add(persistent({ origin: humanOrigin }));
    w.files.write("review-loop");
    w.files.write("outer-flow", outerOn("done"));
    // A system one is not archived: it is left as it was, and reported.
    w.files.write("a-flow", nesting("review-loop", { name: "a-flow" }), {
      system: true,
    });

    const synced = w.run();

    expect(synced.defaults).toMatchObject([
      { name: "outer-flow", status: "archived", offFor: "review-loop" },
    ]);
    expect(w.stored("a-flow")).toBeUndefined();
    for (const name of ["a-flow", "outer-flow"]) {
      const told = synced.problems.find((p) => p.name === name)?.problem;
      expect(told).toContain(name);
      expect(told).toContain("review-loop");
    }
  });

  it("resolves the nested name of a default among the shapes of maorch only", () => {
    const holder = persistent({ id: "o", name: "outer", origin: maorch });
    const mine = persistent({ id: "h", origin: humanOrigin });
    const shipped = persistent({ id: "m", origin: maorch });

    expect(resolveNested("review-loop", holder, [mine])).toHaveProperty(
      "problem",
    );
    expect(
      resolveNested("review-loop", holder, [mine, shipped]),
    ).toMatchObject({ shape: { id: "m" } });
  });

  it("resolves the nested name of another shape from its scope", () => {
    const holder = persistent({
      id: "o",
      name: "outer",
      scope: "project:p1",
      origin: humanOrigin,
    });
    const wide = persistent({ id: "g", origin: humanOrigin });
    const own = persistent({
      id: "p",
      scope: "project:p1",
      origin: humanOrigin,
    });

    expect(resolveNested("review-loop", holder, [wide, own])).toMatchObject({
      shape: { id: "p" },
    });
  });

  it("does not let a shape of the human satisfy what a default nests", () => {
    for (const shape of [content(), nesting("review-loop")]) {
      w.define.execute(
        new DefineShapeCommand(by(human), shape, "persistent"),
      );
    }
    const outer = w.shapes.list().find((s) => s.name === "outer-flow");
    const held = w.shapes.get(outer?.id as string);

    const { problems } = w.check.execute(
      new CheckShapeQuery(human, { ...held, origin: maorch } as never),
    );

    expect(problems).not.toEqual([]);
  });
});
