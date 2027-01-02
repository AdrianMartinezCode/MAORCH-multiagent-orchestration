import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ShapeListing } from "../../domain/model/shape-request.ts";
import type { ListShapesQuery } from "../../queries/list-shapes/list-shapes.query.ts";

export interface ListShapesPort
  extends UseCase<ListShapesQuery, readonly ShapeListing[]> {}
