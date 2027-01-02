import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ShapeHistory } from "../../domain/model/shape-request.ts";
import type { ListShapeVersionsQuery } from "../../queries/list-shape-versions/list-shape-versions.query.ts";

export interface ListShapeVersionsPort
  extends UseCase<ListShapeVersionsQuery, ShapeHistory> {}
