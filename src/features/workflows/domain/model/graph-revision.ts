// One graph that a run had (docs/plan/workflow-graphs/w4-engine.md, "Tables"):
// the first one, and one more with each revision. Never changed.

import type { Graph } from "./graph.ts";
import type { RunValues } from "./run.ts";
import type { ShapeVersionRef } from "./shape.ts";

export type GraphRevision = {
  readonly runId: string;
  /** 0 for the graph the run started with. */
  readonly revision: number;
  readonly graph: Graph;
  readonly parameters: RunValues;
  /** The versions of the shapes it nests, by the name its nodes give. */
  readonly shapes: Readonly<Record<string, ShapeVersionRef>>;
  /** Who made it. */
  readonly by: string;
  readonly why: string;
  readonly at: string;
};
