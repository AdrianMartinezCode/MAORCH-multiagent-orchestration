// What `revise-run` adds around the rules of `run-revision.ts`: the money, the
// cap on executions, what is new for the gate, and how the run goes on.

import { USED } from "./engine-limits.ts";
import type { EngineDraft } from "./engine-plan.ts";
import type { Graph } from "./graph.ts";
import type { GraphProblem } from "./graph-check-problem.ts";
import {
  capOf,
  executionsUsed,
  maxExecutionsOf,
  type RunValues,
  type WorkflowRun,
} from "./run.ts";
import { smallestLimit } from "./run-money.ts";

/** For a node that lists agents, the one the run had chosen, if still listed. */
export function keptChoices(
  old: Graph,
  graph: Graph,
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    graph.nodes.flatMap((node) => {
      if (node.kind !== "agent" || !Array.isArray(node.agent)) return [];
      const before = old.nodes.find((n) => n.id === node.id);
      return before?.kind === "agent" &&
        typeof before.agent === "string" &&
        node.agent.includes(before.agent)
        ? [[node.id, before.agent]]
        : [];
    }),
  );
}

/** What a run on `graph` holds: its values, and the defaults for the rest. */
export function valuesOn(graph: Graph, held: RunValues): RunValues {
  const defaults = (graph.parameters ?? []).flatMap((p) =>
    p.default === undefined ? [] : [[p.name, p.default] as const],
  );
  return { ...Object.fromEntries(defaults), ...held };
}

/** The agents, with their places, that the old graph gave no work to there. */
export function newTargets(
  before: ReadonlyMap<string, readonly string[]>,
  after: ReadonlyMap<string, readonly string[]>,
): ReadonlyMap<string, readonly string[]> {
  return new Map(
    [...after].flatMap(([agent, places]) => {
      const had = new Set(before.get(agent));
      const added = places.filter((at) => !had.has(at));
      return added.length > 0 ? [[agent, added] as const] : [];
    }),
  );
}

export type BudgetChange = {
  /** What the run has of its own after the revision. */
  readonly usd?: number;
  /** How much that adds to what it had; 0 when it adds nothing. */
  readonly addedUsd: number;
  readonly problems: readonly GraphProblem[];
};

/**
 * The budget that is asked for, else a `limits.budget_usd` that the new graph
 * changed, else what the run had. It is raised only as far as the task of the
 * owner has money.
 */
export function budgetChange(
  had: number | undefined,
  asked: number | undefined,
  { old, graph }: { readonly old: Graph; readonly graph: Graph },
  money: { readonly spentUsd: number; readonly taskLeftUsd?: number },
): BudgetChange {
  const problem = (text: string): BudgetChange => ({
    ...(had !== undefined && { usd: had }),
    addedUsd: 0,
    problems: [{ at: "budget", problem: text }],
  });
  if (asked !== undefined && !(Number.isFinite(asked) && asked > 0)) {
    return problem("`budget_usd` must be a positive number.");
  }
  const limit = graph.limits?.budgetUsd;
  const drawn = limit === old.limits?.budgetUsd ? undefined : limit;
  const usd =
    asked === undefined ? (drawn ?? had) : smallestLimit(asked, drawn);
  const addedUsd =
    usd !== undefined && had !== undefined ? Math.max(0, usd - had) : 0;
  const { spentUsd, taskLeftUsd } = money;
  if (
    addedUsd > 0 &&
    usd !== undefined &&
    taskLeftUsd !== undefined &&
    usd - spentUsd > taskLeftUsd + 1e-9
  ) {
    const most = (spentUsd + taskLeftUsd).toFixed(2);
    return problem(
      `The task has $${taskLeftUsd.toFixed(2)} left, so the budget of the run can be $${most} at most.`,
    );
  }
  return { ...(usd !== undefined && { usd }), addedUsd, problems: [] };
}

/** New steps in a run that has no executions left would never start. */
export function executionProblems(
  old: WorkflowRun,
  revised: WorkflowRun,
  nested: boolean,
): readonly GraphProblem[] {
  const cap = nested ? capOf(revised) : maxExecutionsOf(revised.graph);
  const used = executionsUsed(revised) + (revised.tree?.elsewhere ?? 0);
  const adds = revised.graph.nodes.some(
    (n) => n.kind !== "end" && !old.graph.nodes.some((o) => o.id === n.id),
  );
  if (!adds || used < cap) return [];
  const problem = `The run has used ${used} of its ${cap} executions, so no new step would start.`;
  return [{ at: "graph", problem }];
}

/** Whether a reason says that a limit of the run is used up. */
export const waitsForLimit = (reason: string | undefined): boolean =>
  Object.values(USED).some((used) => used === reason);

/**
 * Takes the draft on to the revised run. What waited for a limit asks again,
 * the owner has acted, and what is due by the new graph starts.
 */
export function goOn(
  draft: EngineDraft,
  revised: WorkflowRun,
  nested: boolean,
): void {
  const { tree } = revised;
  // The outermost run sets the cap of its tree.
  draft.move(
    tree && !nested
      ? {
          ...revised,
          tree: { ...tree, cap: maxExecutionsOf(revised.graph) },
        }
      : revised,
  );
  for (const attempt of draft.all()) {
    if (!waitsForLimit(attempt.reason)) continue;
    const { reason: _, ...rest } = attempt;
    draft.put({ ...rest, told: false });
  }
  draft.beginAnew();
  draft.startDue();
}
