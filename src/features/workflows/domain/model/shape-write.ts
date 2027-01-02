// What the writes of a shape share: who the version is by.

import type { ShapeMadeBy, ShapeOrigin } from "./shape.ts";
import type { ShapeRequester } from "./shape-request.ts";

export function authorOf(
  { actor, tainted, task }: ShapeRequester,
  now: number,
): {
  readonly origin: ShapeOrigin;
  readonly madeBy: ShapeMadeBy;
  readonly tainted: boolean;
} {
  const agent = actor.kind === "agent" ? actor.agent : null;
  return {
    origin:
      agent === null
        ? { kind: "human", id: "human" }
        : { kind: "agent", id: agent },
    madeBy: { agent, task: task ?? null, at: new Date(now).toISOString() },
    tainted,
  };
}
