import type { ShapeSummary, ShapeView } from "../../domain/model/shape-runs.ts";

export interface ShapeRunsReader {
  /** Every shape in use or that has run, by name. */
  shapes(): readonly ShapeSummary[];
  /** Null when `shapes` does not list the name. */
  shape(name: string): ShapeView | null;
}
