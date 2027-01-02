import type { ShapeActor } from "../../domain/model/shape-access.ts";

/** The agents and teams that a graph may name. */
export type ShapeParts = {
  /** Agent ids. */
  readonly agents: readonly string[];
  /** Team addresses: `team:<id>`. */
  readonly teams: readonly string[];
};

export interface ShapePartsReader {
  /** Those `actor` may use from `workspace`, a plugin's among them. */
  usableBy(actor: ShapeActor, workspace?: string): ShapeParts;
}
