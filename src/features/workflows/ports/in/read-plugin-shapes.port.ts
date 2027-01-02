import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PluginShapes } from "../../domain/model/plugin-shape.ts";
import type { ReadPluginShapesQuery } from "../../queries/read-plugin-shapes/read-plugin-shapes.query.ts";

export interface ReadPluginShapesPort
  extends UseCase<ReadPluginShapesQuery, readonly PluginShapes[]> {}
