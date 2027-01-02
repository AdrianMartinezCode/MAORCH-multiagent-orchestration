// What the page is told of the shapes and their runs, beside the folders: each
// shape is a row of the plain sequence kind. A shape and a folder with one name
// are one row.

import { DEFAULT_KIND } from "./kinds/workflow-kind.ts";
import type { WorkflowEntry, WorkflowStep } from "./workflow-listing.ts";
import type { WorkflowRun } from "./workflow-run.ts";

/** The shapes of one name, as one. */
export type ShapeSummary = {
  readonly name: string;
  readonly owner: WorkflowEntry["owner"];
  readonly ownerId?: string;
  readonly description: string;
  /** How many steps its graph has. */
  readonly steps: number;
  readonly runs: number;
  readonly running: number;
};

export type ShapeView = {
  readonly summary: ShapeSummary;
  /** In the order they ran in the newest run; the others after them. */
  readonly steps: WorkflowStep[];
  /** Newest first. */
  readonly runs: WorkflowRun[];
};

/** The row of a shape that has no folder; `dir` matches no folder's error. */
export function shapeEntry(shape: ShapeSummary): WorkflowEntry {
  return {
    name: shape.name,
    owner: shape.owner,
    ...(shape.ownerId !== undefined && { ownerId: shape.ownerId }),
    description: shape.description,
    kind: DEFAULT_KIND,
    files: shape.steps,
    subWorkflows: 0,
    attachedBy: [],
    dir: `shape:${shape.name}`,
  };
}
