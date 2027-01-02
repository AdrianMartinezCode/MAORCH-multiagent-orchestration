import { describe, expect, it } from "vitest";
import { UnreadableShapeError } from "../../../src/features/workflows/domain/errors/unreadable-shape.error.ts";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import { CheckShapeQuery } from "../../../src/features/workflows/queries/check-shape/check-shape.query.ts";
import { InMemoryShapeRepository } from "../../core/fakes/in-memory-shape.repository.ts";
import { agent, edge, end } from "./support/check.ts";
import { builder, world } from "./support/shape-use-cases.ts";
import { ephemeral, persistent } from "./support/shapes.ts";

const nests = (shape: string): Graph => ({
  start: "n",
  nodes: [
    { id: "n", kind: "workflow", shape, outcomes: ["done"] },
    end("done"),
  ],
  edges: [edge("n", "done")],
});

const candidate = (graph: Graph) =>
  new CheckShapeQuery(
    builder,
    ephemeral({ id: "new", name: "candidate", graph }),
  );

describe("checking a shape", () => {
  it("answers no problems and the shapes it nests", () => {
    const { shapes, check } = world();
    shapes.add(persistent());

    const found = check.execute(candidate(nests("review-loop")));

    expect(found.problems).toEqual([]);
    expect(found.nested.map((s) => s.id)).toEqual(["s1"]);
  });

  it("tells every problem of the graph at once", () => {
    const { check } = world();
    const graph: Graph = {
      start: "a",
      nodes: [
        agent("a", { agent: "ghost" }),
        agent("b", { agent: "ghost" }),
        end("done"),
      ],
      edges: [edge("a", "b"), edge("b", "done")],
    };

    const { problems } = check.execute(candidate(graph));

    expect(problems.map((p) => p.at)).toEqual(["node a", "node b"]);
  });

  it("tells a nested shape the agent may not see at its node", () => {
    const { shapes, check } = world();
    shapes.add(persistent({ scope: "project:p2" }));

    const { problems } = check.execute(candidate(nests("review-loop")));

    expect(problems.map((p) => p.at)).toContain("node n");
  });

  it("tells a nested shape that does not read at its node", () => {
    class Unreadable extends InMemoryShapeRepository {
      override get(id: string, version?: number) {
        if (id === "e1") throw new UnreadableShapeError(id, 1, "broken graph");
        return super.get(id, version);
      }
    }
    const shapes = new Unreadable();
    shapes.add(ephemeral());

    const { problems } = world(shapes).check.execute(candidate(nests("e1")));

    expect(problems.map((p) => p.at)).toContain("node n");
  });
});
