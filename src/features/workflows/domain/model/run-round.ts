// What outlives a new round (docs/plan/workflow-graphs/semantics.md, "When a new
// round starts"): what a drop took from outside it, and the work that went into
// a node whose mark the round removes.

import type { Mark, WorkflowRun } from "./run.ts";
import { leadsTo } from "./run.ts";
import { edgesKept } from "./run-edges.ts";

/**
 * The run in which the joins ahead of `target` have back the arrivals they
 * dropped from outside the round: nobody will do that work again. A drop's mark
 * at its own join says the work is still unused: it goes when the join runs, and
 * when a round runs the sender again. A drop given back is no longer reported.
 */
export function givenBack(run: WorkflowRun, target: string): WorkflowRun {
  const { graph, executions } = run;
  const back = run.marks.filter(
    ({ at, from, via }) =>
      via === at &&
      leadsTo(graph, target, at) &&
      !leadsTo(graph, target, from) &&
      // Not a sender that runs, or ran again and went elsewhere.
      executions
        .findLast((e) => e.node === from)
        ?.took?.some((e) => e.to === at),
  );
  if (back.length === 0) return run;
  const returned = (join: string, from: string) =>
    back.some((m) => m.at === join && m.from === from);
  return {
    ...run,
    arrivals: [
      ...run.arrivals,
      ...back.map(({ at, from }) => ({ to: at, from, loop: false })),
    ],
    marks: run.marks.filter((m) => !m.via || !returned(m.via, m.from)),
    dropped: run.dropped.filter(
      (d) => !d.arrivedFrom.some((from) => returned(d.at, from)),
    ),
  };
}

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
