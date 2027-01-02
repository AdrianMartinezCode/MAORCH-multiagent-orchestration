import { describe, expect, it } from "vitest";
import { ListShapesQuery } from "../../../src/features/workflows/queries/list-shapes/list-shapes.query.ts";
import { builder, human, world } from "./support/shape-use-cases.ts";
import { ephemeral, persistent } from "./support/shapes.ts";

describe("listing shapes", () => {
  it("shows what a caller needs to choose one, without graphs", () => {
    const { shapes, list } = world();
    shapes.add(persistent());

    const [listing] = list.execute(new ListShapesQuery(builder));

    expect(listing).toMatchObject({
      ref: "review-loop",
      title: "Review loop",
      description: "Builds and reviews",
      whenToUse: "A change",
      notFor: "A question",
      parameters: [],
      lifetime: "persistent",
      status: "active",
      origin: { kind: "agent", id: "builder" },
    });
    expect(listing).not.toHaveProperty("graph");
  });

  it("shows only the active ones unless asked", () => {
    const { shapes, list } = world();
    shapes.add(persistent());
    shapes.add(persistent({ id: "s2", name: "old", status: "archived" }));

    const refs = (query: ListShapesQuery) =>
      list.execute(query).map((s) => s.ref);

    expect(refs(new ListShapesQuery(human))).toEqual(["review-loop"]);
    expect(refs(new ListShapesQuery(human, ["archived"]))).toHaveLength(1);
  });

  it("hides the shapes of other projects from an agent", () => {
    const { shapes, list } = world();
    shapes.add(persistent({ scope: "project:p2" }));

    expect(list.execute(new ListShapesQuery(builder))).toEqual([]);
  });

  it("gives each shape the ref that names it", () => {
    const { shapes, list } = world();
    shapes.add(persistent());
    shapes.add(persistent({ id: "s2", scope: "project:p1" }));
    shapes.add(ephemeral());

    const found = list.execute(new ListShapesQuery(builder));

    expect(Object.fromEntries(found.map((s) => [s.id, s.ref]))).toEqual({
      s1: "global:review-loop",
      s2: "review-loop",
      e1: "e1",
    });
  });
});
