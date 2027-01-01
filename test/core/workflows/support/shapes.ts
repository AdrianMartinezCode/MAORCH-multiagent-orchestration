// Shapes for the `shape*` tests.

import {
  Shape,
  type ShapeMadeBy,
} from "../../../../src/features/workflows/domain/model/shape.ts";
import { line } from "./check.ts";

export const madeBy: ShapeMadeBy = {
  agent: "builder",
  task: "t1",
  at: "2027-01-01T00:00:00.000Z",
};

export type Fields = Parameters<typeof Shape.create>[0];

/** An active global shape that the agent `builder` made. */
export function fields(extra: Partial<Fields> = {}): Fields {
  return {
    id: "s1",
    name: "review-loop",
    title: "Review loop",
    description: "Builds and reviews",
    whenToUse: "A change",
    notFor: "A question",
    scope: "global",
    origin: { kind: "agent", id: "builder" },
    lifetime: "persistent",
    status: "active",
    madeBy,
    tainted: false,
    graph: line,
    ...extra,
  };
}

export function persistent(extra: Partial<Fields> = {}): Shape {
  return Shape.create(fields(extra));
}

/** An active ephemeral shape of the tree of task `t1`. */
export function ephemeral(extra: Partial<Fields> = {}): Shape {
  return Shape.create(
    fields({
      id: "e1",
      scope: "project:p1",
      lifetime: "ephemeral",
      topTask: "t1",
      ...extra,
    }),
  );
}
