import type {
  Shape,
  ShapeLifetime,
  ShapeScope,
  ShapeStatus,
  ShapeSummary,
} from "../../domain/model/shape.ts";
import type { ShapeVersion } from "../../domain/model/shape-request.ts";

export type ShapeFilter = {
  /**
   * What an agent of this project and tree sees by scope; left out, every shape,
   * as the human does.
   */
  readonly seenFrom?: {
    readonly project: string | null;
    readonly topTask: string;
  };
  readonly statuses?: readonly ShapeStatus[];
  readonly lifetimes?: readonly ShapeLifetime[];
};

export type UnreadableShape = {
  readonly id: string;
  readonly version: number;
  readonly problem: string;
};

export type FoundShapes = {
  readonly shapes: readonly Shape[];
  /** Stored ones that matched and no longer read. */
  readonly unreadable: readonly UnreadableShape[];
};

/** Which defaults are on; one that was never switched is on. */
export type DefaultSwitches = {
  /** The switch of all of them. */
  readonly all: boolean;
  /** The ones switched by name. */
  readonly named: ReadonlyMap<string, boolean>;
};

/** Shapes, every version of each, and the switches of the defaults. */
export interface ShapeRepository {
  /**
   * Stores a new shape and its version 1. Throws `ShapeNameTakenError` when an
   * active or draft persistent shape of the scope has the name.
   */
  add(shape: Shape): void;
  /**
   * Stores `next`, the version after the one that was read. Throws
   * `ShapeConflictError` when a version was added or the status changed since.
   */
  addVersion(next: Shape): void;
  /**
   * Changes the status of the shape as it was read. Throws
   * `ShapeConflictError` like `addVersion`, and `ShapeNameTakenError` like `add`.
   */
  setStatus(
    read: Pick<ShapeSummary, "id" | "version" | "status">,
    status: ShapeStatus,
  ): void;
  /**
   * Changes whether the server starts the shape, which is not part of a version.
   * Only the sync of the defaults does.
   */
  setSystem(id: string, system: boolean): void;
  /**
   * The latest version, or the given one with the status of now. Throws
   * `UnreadableShapeError` for a stored one that no longer reads.
   */
  get(id: string, version?: number): Shape | null;
  /** Every version, the newest first. None for an unknown shape. */
  versions(id: string): readonly ShapeVersion[];
  /** The persistent shapes of that name, of every status; in one scope or all. */
  findByName(name: string, scope?: ShapeScope): FoundShapes;
  /** Latest versions without their graphs, by name, scope and id. */
  list(filter?: ShapeFilter): readonly ShapeSummary[];
  /** The ephemeral shapes made in the tree of `topTask`, without their graphs. */
  ephemeralOf(topTask: string): readonly ShapeSummary[];
  switches(): DefaultSwitches;
  /** `name` null switches all the defaults. */
  setSwitch(name: string | null, on: boolean): void;
}
