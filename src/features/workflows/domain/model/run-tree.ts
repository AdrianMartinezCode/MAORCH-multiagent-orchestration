// The runs of one task as trees: a run and those nested in it.

import type { Attempt } from "./attempt.ts";
import type { RunSummary } from "./stored-run.ts";

/** The runs nested in `runId`, at any level, among `all`. */
export function runsBelow(
  all: readonly RunSummary[],
  runId: string,
): readonly RunSummary[] {
  return all
    .filter((run) => run.parent?.runId === runId)
    .flatMap((run) => [run, ...runsBelow(all, run.id)]);
}

/**
 * What was spent in a run and below it, by now: a step that goes on costs what
 * its task or its nested run costs at this moment.
 */
export function treeCostUsd(
  runId: string,
  attemptsOf: (runId: string) => readonly Attempt[],
  taskCostUsd: (taskId: string) => number | undefined,
): number {
  return attemptsOf(runId).reduce((sum, { state, by, costUsd }) => {
    if (state !== "ended" && by?.kind === "task") {
      return sum + (taskCostUsd(by.id) ?? costUsd);
    }
    if (state !== "ended" && by?.kind === "run") {
      return sum + treeCostUsd(by.id, attemptsOf, taskCostUsd);
    }
    return sum + costUsd;
  }, 0);
}

/** The open runs that are not nested in another. */
export function openTopRuns(all: readonly RunSummary[]): readonly RunSummary[] {
  return all.filter((run) => run.status === "open" && !run.parent);
}

/** Why the task that carries out `attempt` is not over yet, or undefined. */
export function stepHold(attempt: Attempt | null): string | undefined {
  return attempt?.state === "running" && attempt.outcome === undefined
    ? "This task is a step of a workflow and has no result yet. Call `finish_node` with an outcome before the task ends."
    : undefined;
}

/** Why a task with these runs is not over yet, or undefined. */
export function runsHold(all: readonly RunSummary[]): string | undefined {
  const open = openTopRuns(all).map((run) => `\`${run.id}\``);
  if (open.length === 0) return undefined;
  const runs = open.length === 1 ? "workflow run" : "workflow runs";
  return `This task has the open ${runs} ${open.join(", ")}. End your turn and the run goes on, or cancel the run first.`;
}
