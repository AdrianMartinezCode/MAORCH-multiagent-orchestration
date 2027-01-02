import { describe, expect, it } from "vitest";
import { ShapeNotFoundError } from "../../../src/features/workflows/domain/errors/shape-not-found.error.ts";
import { ListShapeVersionsQuery } from "../../../src/features/workflows/queries/list-shape-versions/list-shape-versions.query.ts";
import { ListShapeVersionsUseCase } from "../../../src/features/workflows/queries/list-shape-versions/list-shape-versions.use-case.ts";
import { InMemoryShapeRepository } from "../fakes/in-memory-shape.repository.ts";
import { builder, human } from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";

describe("the versions of a shape", () => {
  const world = () => {
    const shapes = new InMemoryShapeRepository();
    return { shapes, versions: new ListShapeVersionsUseCase(shapes) };
  };

  it("come with the one in use, by name and by id", () => {
    const { shapes, versions } = world();
    shapes.add(persistent());
    shapes.addVersion({ ...persistent(), version: 2 });

    const byName = versions.execute(
      new ListShapeVersionsQuery(human, "review-loop"),
    );

    expect(byName).toMatchObject({ ref: "review-loop", id: "s1", latest: 2 });
    expect(byName.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(versions.execute(new ListShapeVersionsQuery(human, "s1"))).toEqual(
      byName,
    );
  });

  it("are refused for a shape the asker does not see", () => {
    const { shapes, versions } = world();
    shapes.add(persistent({ scope: "project:p2" }));
    expect(() =>
      versions.execute(new ListShapeVersionsQuery(builder, "review-loop")),
    ).toThrow(ShapeNotFoundError);
  });
});
