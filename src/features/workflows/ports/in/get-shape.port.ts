import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ShapeDetail } from "../../domain/model/shape-request.ts";
import type { GetShapeQuery } from "../../queries/get-shape/get-shape.query.ts";

export interface GetShapePort extends UseCase<GetShapeQuery, ShapeDetail> {}
