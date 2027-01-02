import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { DefaultState } from "../../domain/model/default-shape.ts";
import type { ListDefaultShapesQuery } from "../../queries/list-default-shapes/list-default-shapes.query.ts";

export interface ListDefaultShapesPort
  extends UseCase<ListDefaultShapesQuery, readonly DefaultState[]> {}
