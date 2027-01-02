import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import type { ShapeSummary } from "../../domain/model/shape.ts";
import type { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";

export type ShapeChecked = {
  /** Of the graph, and of the shapes that the write would break. */
  readonly problems: readonly GraphProblem[];
  /** Every shape it nests that the actor may see, at any level. */
  readonly nested: readonly ShapeSummary[];
};

/** Runs inside the caller's transaction. */
export interface CheckShapePort
  extends UseCase<CheckShapeQuery, ShapeChecked> {}
