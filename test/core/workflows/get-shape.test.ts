import { describe, expect, it } from "vitest";
import { ShapeNotFoundError } from "../../../src/features/workflows/domain/errors/shape-not-found.error.ts";
import { GetShapeQuery } from "../../../src/features/workflows/queries/get-shape/get-shape.query.ts";
import { looped } from "./support/check.ts";
import { builder, human, json, world } from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";

const messageOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    if (error instanceof ShapeNotFoundError) return error.message;
    throw error;
  }
  throw new Error("expected ShapeNotFoundError");
};

describe("getting a shape", () => {
  it("answers the graph in the JSON format", () => {
    const { shapes, get } = world();
    shapes.add(persistent({ graph: looped }));

    const detail = get.execute(new GetShapeQuery(builder, "review-loop"));

    expect(detail.ref).toBe("review-loop");
    expect(detail.shape).toMatchObject({ id: "s1", version: 1 });
    expect(detail.graph).toEqual(json.write(looped));
  });

  it("answers any version by ref, the latest when left out", () => {
    const { shapes, get } = world();
    shapes.add(persistent());
    shapes.addVersion({ ...persistent(), version: 2, title: "Second" });

    const version = (asked?: number) =>
      get.execute(new GetShapeQuery(builder, "review-loop", asked)).shape;

    expect(version()).toMatchObject({ version: 2, title: "Second" });
    expect(version(1)).toMatchObject({ version: 1, title: "Review loop" });
  });

  it("tells an unknown ref and an invisible one alike", () => {
    const empty = world();
    const other = world();
    other.shapes.add(persistent({ scope: "project:p2" }));
    const query = new GetShapeQuery(builder, "review-loop");

    expect(messageOf(() => other.get.execute(query))).toBe(
      messageOf(() => empty.get.execute(query)),
    );
  });

  it("hides an archived shape from an agent, not from the human", () => {
    const { shapes, get } = world();
    shapes.add(persistent({ status: "archived" }));
    const ask = (actor: typeof human) =>
      get.execute(new GetShapeQuery(actor, "review-loop"));

    expect(() => ask(builder)).toThrow(ShapeNotFoundError);
    expect(ask(human).shape.status).toBe("archived");
  });
});
