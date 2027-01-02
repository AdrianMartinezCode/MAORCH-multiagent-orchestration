import type { Shape } from "../../domain/model/shape.ts";
import type { ShapeActor } from "../../domain/model/shape-access.ts";

export class CheckShapeQuery {
  constructor(
    readonly actor: ShapeActor,
    /** The shape as the write would store it. */
    readonly candidate: Shape,
    readonly workspace?: string,
    /**
     * Check against these shapes only, not the stored ones: for the defaults,
     * which are written together and nest only one another.
     */
    readonly among?: readonly Shape[],
    /** Check its graph only, not what a write would break: for a start. */
    readonly alone?: boolean,
    /**
     * Agents and teams that are there besides those listed: a plugin's own,
     * while it is validated and not loaded yet.
     */
    readonly also?: {
      readonly agents: readonly string[];
      readonly teams: readonly string[];
    },
  ) {}
}
