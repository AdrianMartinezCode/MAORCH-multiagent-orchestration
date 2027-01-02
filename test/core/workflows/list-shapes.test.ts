import { describe, expect, it } from "vitest";
import { UnreadableShapeError } from "../../../src/features/workflows/domain/errors/unreadable-shape.error.ts";
import { ListShapesQuery } from "../../../src/features/workflows/queries/list-shapes/list-shapes.query.ts";
import { ListShapesUseCase } from "../../../src/features/workflows/queries/list-shapes/list-shapes.use-case.ts";
import { builder, human, world } from "./support/shape-use-cases.ts";
import { ephemeral, persistent } from "./support/shapes.ts";
import { at, graphRevision, storedRun } from "./support/stored-runs.ts";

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

  it("gives the human the use of each shape and its nodes by kind", () => {
    const { shapes, runs, list } = world();
    shapes.add(persistent());
    runs.open(storedRun({ shape: { id: "s1", version: 1 } }), graphRevision());

    const [listing] = list.execute(new ListShapesQuery(human));

    expect(listing?.use).toEqual({
      runs: 1,
      open: 1,
      adapted: 0,
      lastStartedAt: at(0),
    });
    const nodes = shapes.get("s1")?.graph.nodes ?? [];
    expect(listing?.nodes).toEqual(
      Object.fromEntries(
        nodes.map((n) => [
          n.kind,
          nodes.filter((m) => m.kind === n.kind).length,
        ]),
      ),
    );
    expect(Object.keys(listing?.nodes ?? {}).length).toBeGreaterThan(1);
  });

  it("says a shape never ran without a last start", () => {
    const { shapes, list } = world();
    shapes.add(persistent());

    const [listing] = list.execute(new ListShapesQuery(human));

    expect(listing?.use).toStrictEqual({ runs: 0, open: 0, adapted: 0 });
  });

  it("does not show an agent the use or the nodes", () => {
    const { shapes, list } = world();
    shapes.add(persistent());

    const [listing] = list.execute(new ListShapesQuery(builder));

    expect(listing).not.toHaveProperty("use");
    expect(listing).not.toHaveProperty("nodes");
  });

  it("keeps a shape that no longer reads, without its nodes", () => {
    const { shapes, runs } = world();
    shapes.add(persistent());
    const unreadable = new ListShapesUseCase(
      {
        list: () => shapes.list(),
        get: (id) => {
          throw new UnreadableShapeError(id, 1, "broken");
        },
      },
      runs,
    );

    const [listing] = unreadable.execute(new ListShapesQuery(human));

    expect(listing).toMatchObject({ id: "s1", use: { runs: 0 } });
    expect(listing).not.toHaveProperty("nodes");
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
