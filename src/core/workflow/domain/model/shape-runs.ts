// What the page is told of the shapes and their runs.

import type { WorkflowEntry, WorkflowStep } from "./workflow-listing.ts";
import type { WorkflowRun } from "./workflow-run.ts";

/** The shapes of one name, as one. */
export type ShapeSummary = {
  readonly name: string;
  readonly owner: WorkflowEntry["owner"];
  readonly ownerId?: string;
  readonly description: string;
  /** Of its graph, in the order it is written. */
  readonly steps: readonly WorkflowStep[];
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
