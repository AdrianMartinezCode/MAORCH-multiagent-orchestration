// What outlives a new round (docs/plan/workflow-graphs/semantics.md, "When a new
// round starts"): the work that went into a node whose mark the round removes.

import type { Mark, WorkflowRun } from "./run.ts";
import { leadsTo } from "./run.ts";
import { edgesKept } from "./run-edges.ts";

/**
 * The marks that the round starting at `target` leaves, read from the run before
 * the round removes the earlier marks. A node N ahead of `target` had turned
 * away from a join T: what started its executions is followed back. Each node P
 * outside the round that this reaches had started a node E inside it, and now
 * counts as turned away from T, unless another edge it took leads there. The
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
  // What came before the join last began had reached it by then.
  const since = executions.findLastIndex((e) => e.node === at);
  const marks: Mark[] = [];
  const followed = new Set<number>();
  const follow = (name: string, end: number) => {
    for (let i = since + 1; i < end; i++) {
      if (executions[i]?.node === name) followed.add(i);
    }
  };
  follow(node, executions.length);
  // A set is walked in insertion order, additions included.
  for (const index of followed) {
    const started = executions[index];
    if (!started) continue;
    for (const from of started.arrivedFrom) {
      // The round does the target's work again.
      if (from === target) continue;
      if (leadsTo(graph, target, from)) {
        follow(from, index);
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
