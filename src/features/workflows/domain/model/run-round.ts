// What outlives a new round (docs/plan/workflow-graphs/semantics.md, "When a new
// round starts"): the work that went into a node whose mark the round removes.

import type { Mark, WorkflowRun } from "./run.ts";
import { leadsTo } from "./run.ts";
import { edgesKept } from "./run-edges.ts";

/**
 * The marks that the round starting at `target` leaves, read from the run before
 * the round removes the earlier marks. A node N ahead of `target` had turned
 * away from a join T: what started its last execution is followed back. Each
 * node P outside the round that this reaches had started a node E inside it, and
 * now counts as turned away from T, unless another edge it took leads there. The
 * mark goes when E runs again.
 */
export function marksLeftByRound(
  run: WorkflowRun,
  target: string,
): readonly Mark[] {
  const removed = run.marks.filter(
    (m) =>
      m.at !== target &&
      m.via !== target &&
      m.from !== target &&
      leadsTo(run.graph, target, m.from),
  );
  return removed.flatMap(({ at, from }) => lostWork(run, target, at, from));
}

/** The marks at `at` for the outside work that went into `node`, inside. */
function lostWork(
  run: WorkflowRun,
  target: string,
  at: string,
  node: string,
): readonly Mark[] {
  const { graph, executions } = run;
  const marks: Mark[] = [];
  const last = executions.findLastIndex((e) => e.node === node);
  const followed = new Set(last < 0 ? [] : [last]);
  // A set is walked in insertion order, additions included.
  for (const index of followed) {
    const started = executions[index];
    if (!started) continue;
    for (const from of started.arrivedFrom) {
      // The round does the target's work again, and at `at` it had arrived.
      if (from === target || from === at) continue;
      if (leadsTo(graph, target, from)) {
        const earlier = executions
          .slice(0, index)
          .findLastIndex((e) => e.node === from);
        if (earlier >= 0) followed.add(earlier);
        continue;
      }
      const another = edgesKept(run, from).some(
        (e) => e.to !== started.node && leadsTo(graph, e.to, at),
      );
      if (!another) marks.push({ at, from, via: started.node });
    }
  }
  return marks;
}
