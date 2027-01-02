// A run as it is kept (docs/plan/workflow-graphs/w4-engine.md, "Tables"): whose
// it is, what it was made from, its status, and the state of the domain.

import type { AttemptKey } from "./attempt.ts";
import type { RunResult, WorkflowRun } from "./run.ts";
import type { ShapeVersionRef } from "./shape.ts";

export type RunStatus = "open" | "ended" | "canceled";

/** How its graph was chosen: a shape as it is, a changed one, or a new one. */
export type RunMade = "used" | "adapted" | "drawn";

/** A stored run without the state of the domain: enough for lists. */
export type RunSummary = {
  readonly id: string;
  readonly ownerAgent: string;
  readonly ownerTask: string;
  readonly shape: ShapeVersionRef;
  readonly made: RunMade;
  /** The shape it was made from. */
  readonly madeFrom?: ShapeVersionRef;
  /** The attempt that this run carries out, for a nested one. */
  readonly parent?: AttemptKey;
  readonly status: RunStatus;
  readonly result?: RunResult;
  /** Absent when it was given none of its own. */
  readonly budgetUsd?: number;
  /** One more with each write of the run. */
  readonly counter: number;
  readonly startedAt: string;
  readonly endedAt?: string;
};

export type StoredRun = RunSummary & { readonly state: WorkflowRun };

/** Only an open run changes its status. */
export function statusMayFollow(from: RunStatus, to: RunStatus): boolean {
  return from === "open" || from === to;
}
