// The shapes as the page and `pnpm cli workflows` list them, and the names of
// old runs (ADR 0108) that no shape has.

import type { ShapeSummary } from "./shape-runs.ts";

export type WorkflowEntry = {
  readonly name: string;
  readonly owner: "shared" | "agent" | "team";
  readonly ownerId?: string;
  /** Absent for a name that only old runs have. */
  readonly description?: string;
  /** How many steps its graph has; 0 when only old runs have the name. */
  readonly steps: number;
  /** `agent:<id>` and `team:<id>` whose `workflows:` name it. */
  readonly attachedBy: readonly string[];
};

/** One step of a workflow: a node of its graph that is not an end. */
export type WorkflowStep = {
  readonly id: string;
  readonly order?: number;
  readonly title: string;
  readonly agent?: string;
  readonly gate?: "human";
  readonly next?: readonly string[];
};

/** The row of `name`; `shape` is null when only old runs have the name. */
export function entryOf(
  name: string,
  shape: ShapeSummary | null,
  attachedBy: readonly string[],
): WorkflowEntry {
  return {
    name,
    owner: shape?.owner ?? "shared",
    ...(shape?.ownerId !== undefined && { ownerId: shape.ownerId }),
    ...(shape && { description: shape.description }),
    steps: shape?.steps.length ?? 0,
    attachedBy,
  };
}
