// Stored runs, their graphs and attempts, for the tests of the run store.

import type { Attempt } from "../../../../src/features/workflows/domain/model/attempt.ts";
import type { GraphRevision } from "../../../../src/features/workflows/domain/model/graph-revision.ts";
import type { WorkflowRun } from "../../../../src/features/workflows/domain/model/run.ts";
import {
  startDue,
  startRun,
} from "../../../../src/features/workflows/domain/model/run-start.ts";
import type { StoredRun } from "../../../../src/features/workflows/domain/model/stored-run.ts";
import { line } from "./check.ts";

export const at = (minute: number): string =>
  new Date(Date.UTC(2027, 0, 1, 0, minute)).toISOString();

/** `line` with its first node running. */
export const started: WorkflowRun = startDue(startRun(line, {})).run;

/** An open run of the task `t1`, with no optional field. */
export function storedRun(extra: Partial<StoredRun> = {}): StoredRun {
  return {
    id: "r1",
    ownerAgent: "builder",
    ownerTask: "t1",
    shape: { id: "s1", version: 1 },
    made: "used",
    status: "open",
    counter: 0,
    startedAt: at(0),
    state: started,
    ...extra,
  };
}

export function graphRevision(
  runId = "r1",
  revision = 0,
  state: WorkflowRun = started,
): GraphRevision {
  return {
    runId,
    revision,
    graph: state.graph,
    parameters: state.parameters,
    shapes: {},
    by: "builder",
    why: revision === 0 ? "start" : "the plan changed",
    at: at(revision),
  };
}

/** A waiting attempt of node `a`, with no optional field. */
export function attempt(extra: Partial<Attempt> = {}): Attempt {
  return {
    runId: "r1",
    node: "a",
    execution: 1,
    try: 1,
    state: "waiting",
    costUsd: 0,
    told: false,
    reminded: false,
    ...extra,
  };
}
