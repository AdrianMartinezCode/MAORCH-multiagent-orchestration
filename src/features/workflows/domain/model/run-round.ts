// What outlives a new round (docs/plan/workflow-graphs/semantics.md, "When a new
// round starts"): the work that went into a node whose mark the round removes.

import type { Mark, WorkflowRun } from "./run.ts";
import { leadsTo } from "./run.ts";
import { edgesKept } from "./run-edges.ts";

/**
 * The marks that the round starting at `target` leaves, read from the run before
 * the round removes the earlier marks. A node N ahead of `target` had turned
 * away from a join: each node outside the round that started N's last execution
 * now counts as turned away from it, unless another edge it took leads there.
 * The mark goes when N runs again.
 */
export function marksLeftByRound(
  run: WorkflowRun,
  target: string,
): readonly Mark[] {
  const { graph } = run;
  const removed = run.marks.filter(
    (m) =>
      m.at !== target &&
      m.via !== target &&
      m.from !== target &&
      leadsTo(graph, target, m.from),
  );
  return removed.flatMap(({ at, from: via }) => {
    const last = run.executions.findLast((e) => e.node === via);
    return (last?.arrivedFrom ?? [])
      .filter(
        (from) =>
          !leadsTo(graph, target, from) &&
          !edgesKept(run, from).some(
            (e) => e.to !== via && leadsTo(graph, e.to, at),
          ),
      )
      .map((from) => ({ at, from, via }));
  });
}
