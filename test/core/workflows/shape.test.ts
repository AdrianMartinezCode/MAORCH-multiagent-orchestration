import { describe, expect, it } from "vitest";
import { InvalidShapeError } from "../../../src/features/workflows/domain/errors/invalid-shape.error.ts";
import { ShapeNotEditableError } from "../../../src/features/workflows/domain/errors/shape-not-editable.error.ts";
import {
  Shape,
  type ShapeOrigin,
} from "../../../src/features/workflows/domain/model/shape.ts";
import { forked } from "./support/check.ts";
import {
  ephemeral,
  type Fields,
  fields,
  madeBy,
  persistent,
} from "./support/shapes.ts";

const human: ShapeOrigin = { kind: "human", id: "owner" };
const maorch: ShapeOrigin = { kind: "maorch", id: "maorch" };
const plugin: ShapeOrigin = { kind: "plugin", id: "p" };
const otherAgent: ShapeOrigin = { kind: "agent", id: "reviewer" };
const later = { agent: "reviewer", task: "t2", at: "2027-01-02T00:00:00.000Z" };

const taint = [
  [false, false, false],
  [false, true, true],
  [true, false, true],
] as const;

describe("Shape.create", () => {
  it("makes a shape at version 1", () => {
    expect(Shape.create(fields())).toEqual({ ...fields(), version: 1 });
  });

  const inTree: Partial<Fields> = { lifetime: "ephemeral", topTask: "t1" };

  it.each<[string, Partial<Fields>]>([
    ["an archived ephemeral shape", { ...inTree, status: "archived" }],
    ["an expired persistent shape", { status: "expired" }],
    ["an ephemeral shape of a human", { ...inTree, origin: human }],
    ["an ephemeral shape of maorch", { ...inTree, origin: maorch }],
    ["an ephemeral shape of a plugin", { ...inTree, origin: plugin }],
    ["an ephemeral shape without a top task", { lifetime: "ephemeral" }],
    ["an ephemeral shape with an empty top task", { ...inTree, topTask: "" }],
    ["a persistent shape with a top task", { topTask: "t1" }],
  ])("refuses %s", (_name, extra) => {
    expect(() => Shape.create(fields(extra))).toThrow(InvalidShapeError);
  });
});

describe("Shape.newVersion", () => {
  const change = { origin: human, madeBy: later, tainted: false };

  it("raises the version, records who changed it and leaves the old one", () => {
    const old = persistent({ scope: "project:p1", status: "draft" });
    const next = Shape.newVersion(old, change);
    expect(next).toEqual({ ...old, ...change, version: 2 });
    expect(old).toEqual(persistent({ scope: "project:p1", status: "draft" }));
  });

  it("replaces the text and the graph that the change gives", () => {
    const text = {
      title: "New title",
      description: "New description",
      whenToUse: "New use",
      notFor: "New limit",
      graph: forked,
    };
    const next = Shape.newVersion(persistent(), { ...change, ...text });
    expect(next).toMatchObject({ ...text, name: "review-loop" });
  });

  it.each(taint)("taints %s changed by %s as %s", (old, by, result) => {
    const shape = persistent({ tainted: old });
    const next = Shape.newVersion(shape, { ...change, tainted: by });
    expect(next.tainted).toBe(result);
  });

  it.each<[string, ShapeOrigin, ShapeOrigin]>([
    ["maorch shape by a human", maorch, human],
    ["maorch shape by an agent", maorch, otherAgent],
    ["maorch shape by a plugin", maorch, plugin],
    ["plugin shape by a human", plugin, human],
    ["plugin shape by another plugin", plugin, { kind: "plugin", id: "q" }],
  ])("refuses a new version of a %s", (_name, origin, by) => {
    const shape = persistent({ origin });
    expect(() => Shape.newVersion(shape, { ...change, origin: by })).toThrow(
      ShapeNotEditableError,
    );
  });

  it.each([maorch, plugin])(
    "takes a new version from the same $kind origin",
    (origin) => {
      const shape = persistent({ origin });
      const next = Shape.newVersion(shape, {
        ...change,
        origin: { ...origin },
      });
      expect(next.version).toBe(2);
    },
  );

  it("refuses a human changing an ephemeral shape", () => {
    expect(() => Shape.newVersion(ephemeral(), change)).toThrow(
      InvalidShapeError,
    );
  });
});

describe("Shape.copy", () => {
  const target = {
    id: "s2",
    scope: "project:p1" as const,
    origin: human,
    lifetime: "persistent" as const,
    status: "draft" as const,
    madeBy,
    tainted: false,
  };

  it("makes version 1 with the original's text and graph", () => {
    const original = Shape.newVersion(persistent(), {
      origin: otherAgent,
      madeBy: later,
      tainted: false,
    });
    expect(Shape.copy(original, target)).toEqual({
      ...original,
      ...target,
      version: 1,
    });
  });

  it("takes the name, text and graph that are given", () => {
    const text = {
      name: "mine",
      title: "Mine",
      description: "My copy",
      whenToUse: "My change",
      notFor: "Else",
      graph: forked,
    };
    const copy = Shape.copy(persistent(), { ...target, ...text });
    expect(copy).toMatchObject(text);
  });

  it.each(taint)("taints %s copied as %s as %s", (old, by, result) => {
    const shape = persistent({ tainted: old });
    const copy = Shape.copy(shape, { ...target, tainted: by });
    expect(copy.tainted).toBe(result);
  });
});

describe("Shape.expire", () => {
  it("expires an ephemeral shape and leaves the original", () => {
    const shape = ephemeral();
    expect(Shape.expire(shape)).toEqual({
      shape: { ...shape, status: "expired" },
    });
    expect(shape.status).toBe("active");
  });

  it("gives an expired shape as it is", () => {
    const shape = ephemeral({ status: "expired" });
    expect(Shape.expire(shape)).toEqual({ shape });
  });

  it("does not expire a persistent shape", () => {
    expect(Shape.expire(persistent())).toEqual({ problem: expect.any(String) });
  });
});
