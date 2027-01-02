// The domain behaviour that the store of shapes needs: system shapes, where a
// persistent shape was made from, archive and restore, and who may do them.

import { describe, expect, it } from "vitest";
import { InvalidShapeError } from "../../../src/features/workflows/domain/errors/invalid-shape.error.ts";
import {
  Shape,
  type ShapeSummary,
} from "../../../src/features/workflows/domain/model/shape.ts";
import {
  archiveProblem,
  type ShapeActor,
  seeProblem,
} from "../../../src/features/workflows/domain/model/shape-access.ts";
import { ephemeral, fields, madeBy, persistent } from "./support/shapes.ts";

const maorch = { kind: "maorch", id: "maorch" } as const;
const human = { kind: "human", id: "adrian" } as const;
const plugin = { kind: "plugin", id: "p" } as const;
const madeFrom = { id: "e0", version: 2 };

const person: ShapeActor = { kind: "human" };
const builder: ShapeActor = {
  kind: "agent",
  agent: "builder",
  topTask: "t1",
  project: "p1",
};
const clean = { actor: builder, tainted: false };

function summary(shape: Shape): ShapeSummary {
  const { graph: _graph, ...rest } = shape;
  return rest;
}

describe("system shapes and what a shape was made from", () => {
  it("keeps system and madeFrom of a persistent shape in a new version", () => {
    const first = persistent({ origin: maorch, system: true, madeFrom });
    const next = Shape.newVersion(first, {
      origin: maorch,
      madeBy,
      tainted: false,
    });
    expect(next).toMatchObject({ version: 2, system: true, madeFrom });
  });

  it("refuses an ephemeral system shape", () => {
    expect(() => ephemeral({ system: true })).toThrow(InvalidShapeError);
  });

  it("refuses an ephemeral shape made from another", () => {
    expect(() => ephemeral({ madeFrom })).toThrow(InvalidShapeError);
  });

  it.each([
    ["agent", { kind: "agent", id: "builder" } as const],
    ["human", human],
    ["plugin", plugin],
  ])("refuses a system shape of %s origin", (_, origin) => {
    expect(() => persistent({ origin, system: true })).toThrow(
      InvalidShapeError,
    );
  });

  it("refuses a new version that takes a system shape from maorch", () => {
    const agentMade = persistent();
    expect(() =>
      Shape.newVersion(
        { ...agentMade, system: true },
        { origin: human, madeBy, tainted: false },
      ),
    ).toThrow(InvalidShapeError);
  });

  it("does not give a copy the system and madeFrom of the original", () => {
    const original = persistent({ origin: maorch, system: true, madeFrom });
    const {
      system: _s,
      madeFrom: _m,
      ...own
    } = fields({
      id: "s2",
      origin: human,
    });
    const copy = Shape.copy(original, own);
    expect(copy).not.toHaveProperty("system");
    expect(copy).not.toHaveProperty("madeFrom");
  });

  it("gives a copy the system and madeFrom that the copy gives", () => {
    const copy = Shape.copy(
      persistent(),
      fields({ id: "s2", origin: maorch, system: true, madeFrom }),
    );
    expect(copy).toMatchObject({ system: true, madeFrom });
  });
});

describe("Shape.archive", () => {
  it.each(["active", "draft"] as const)(
    "archives a %s persistent shape at the same version",
    (status) => {
      const shape = persistent({ status });
      expect(Shape.archive(shape)).toEqual({
        shape: { ...shape, status: "archived" },
      });
    },
  );

  it("leaves an archived shape as the same object", () => {
    const shape = persistent({ status: "archived" });
    const result = Shape.archive(shape);
    expect("shape" in result && result.shape).toBe(shape);
  });

  it("archives a summary without giving it a graph", () => {
    const shape = summary(persistent());
    expect(Shape.archive(shape)).toStrictEqual({
      shape: { ...shape, status: "archived" },
    });
  });

  it.each(["active", "expired"] as const)(
    "gives a problem for an %s ephemeral shape",
    (status) => {
      expect(Shape.archive(ephemeral({ status }))).toEqual({
        problem: expect.any(String),
      });
    },
  );
});

describe("Shape.restore", () => {
  it("makes an archived shape active at the same version", () => {
    const shape = persistent({ status: "archived" });
    expect(Shape.restore(shape)).toEqual({
      shape: { ...shape, status: "active" },
    });
  });

  it("restores a summary", () => {
    const shape = summary(persistent({ status: "archived" }));
    expect(Shape.restore(shape)).toStrictEqual({
      shape: { ...shape, status: "active" },
    });
  });

  it.each(["active", "draft"] as const)(
    "leaves a %s shape as the same object",
    (status) => {
      const shape = persistent({ status });
      const result = Shape.restore(shape);
      expect("shape" in result && result.shape).toBe(shape);
    },
  );

  it.each(["active", "expired"] as const)(
    "gives a problem for an %s ephemeral shape",
    (status) => {
      expect(Shape.restore(ephemeral({ status }))).toEqual({
        problem: expect.any(String),
      });
    },
  );
});

describe("archiveProblem", () => {
  it.each(["active", "expired"] as const)(
    "refuses everyone for an %s ephemeral shape",
    (status) => {
      const shape = summary(ephemeral({ status }));
      expect(archiveProblem(shape, clean)).toEqual(expect.any(String));
      expect(archiveProblem(shape, { actor: person, tainted: false })).toEqual(
        expect.any(String),
      );
    },
  );

  it.each([
    ["global agent-made", persistent()],
    ["maorch", persistent({ origin: maorch })],
    ["plugin", persistent({ origin: plugin, scope: "plugin:p" })],
    ["other project's", persistent({ scope: "project:p2" })],
  ])("lets the human archive a %s shape", (_, shape) => {
    expect(
      archiveProblem(summary(shape), { actor: person, tainted: false }),
    ).toBeUndefined();
  });

  it.each(["active", "archived"] as const)(
    "lets an agent archive or restore an %s agent-made shape of its project",
    (status) => {
      const shape = persistent({
        scope: "project:p1",
        status,
        origin: { kind: "agent", id: "another" },
      });
      expect(archiveProblem(summary(shape), clean)).toBeUndefined();
    },
  );

  it("refuses a tainted thread of an agent", () => {
    const shape = summary(persistent({ scope: "project:p1" }));
    expect(archiveProblem(shape, { actor: builder, tainted: true })).toEqual(
      expect.any(String),
    );
  });

  it.each([
    ["another project's", persistent({ scope: "project:p2" })],
    ["a global", persistent()],
    ["a human-made", persistent({ scope: "project:p1", origin: human })],
    ["a maorch", persistent({ scope: "project:p1", origin: maorch })],
    ["a plugin", persistent({ scope: "project:p1", origin: plugin })],
  ])("refuses an agent for %s shape", (_, shape) => {
    expect(archiveProblem(summary(shape), clean)).toEqual(expect.any(String));
  });

  it("refuses an agent with no project", () => {
    const shape = summary(persistent({ scope: "project:p1" }));
    const actor: ShapeActor = { ...builder, project: null };
    expect(archiveProblem(shape, { actor, tainted: false })).toEqual(
      expect.any(String),
    );
  });
});

describe("seeProblem", () => {
  it("answers for a summary as for the shape", () => {
    const shape = persistent({ scope: "project:p2" });
    expect(seeProblem(summary(shape), builder)).toBe(
      seeProblem(shape, builder),
    );
  });
});
