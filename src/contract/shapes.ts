// What /api/workflow-shapes answers. Being built: the page does not read it yet.

import type {
  DefaultState,
  DefaultSwitched,
} from "../features/workflows/domain/model/default-shape.ts";
import type { GraphProblem } from "../features/workflows/domain/model/graph-check-problem.ts";
import type { ShapeSummary } from "../features/workflows/domain/model/shape.ts";
import type {
  ShapeDetail,
  ShapeHistory,
  ShapeListing,
} from "../features/workflows/domain/model/shape-request.ts";

export type ShapeListResponse = { shapes: readonly ShapeListing[] };

export type ShapeDetailResponse = ShapeDetail;

/** `GET /api/workflow-shapes/:ref/versions`. */
export type ShapeVersionsResponse = ShapeHistory;

/** Of an archive or a restore. */
export type ShapeMovedResponse = { shape: ShapeSummary };

export type DefaultShapesResponse = { defaults: readonly DefaultState[] };

export type DefaultSwitchResponse = DefaultSwitched;

/** A 400, or a 409 for a stale version. */
export type ShapeRefusalResponse = {
  error: string;
  problems: readonly GraphProblem[];
};
