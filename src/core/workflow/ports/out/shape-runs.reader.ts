import type { ShapeSummary, ShapeView } from "../../domain/model/shape-runs.ts";

export interface ShapeRunsReader {
  /** Every shape in use or that has run, one for each name. */
  shapes(): readonly ShapeSummary[];
  /** Every name a shape has, run or not: a `workflows:` entry may be one. */
  names(): readonly string[];
  /** Null when `shapes` does not list the name. */
  shape(name: string): ShapeView | null;
}
