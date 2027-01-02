import type { Graph } from "../../domain/model/graph.ts";
import type { ShapeDraftRead } from "../../domain/model/shape-request.ts";

/** The one JSON format of shapes. */
export interface ShapeJsonGateway {
  read(json: unknown): ShapeDraftRead;
  write(graph: Graph): Readonly<Record<string, unknown>>;
}
