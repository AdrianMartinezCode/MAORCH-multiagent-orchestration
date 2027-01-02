// The runs of one task as trees: a run and those nested in it.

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

/** The open runs that are not nested in another. */
export function openTopRuns(all: readonly RunSummary[]): readonly RunSummary[] {
  return all.filter((run) => run.status === "open" && !run.parent);
}

/** Why a task with these runs is not over yet, or undefined. */
export function runsHold(all: readonly RunSummary[]): string | undefined {
  const open = openTopRuns(all).map((run) => `\`${run.id}\``);
  if (open.length === 0) return undefined;
  const runs = open.length === 1 ? "workflow run" : "workflow runs";
  return `This task has the open ${runs} ${open.join(", ")}. End your turn and the run goes on, or cancel the run first.`;
}
