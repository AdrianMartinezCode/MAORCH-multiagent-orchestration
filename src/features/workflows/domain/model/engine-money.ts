// What a run has spent, promised and still has to hand out, and whether its
// money or its hours are used up.
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { Attempt } from "./attempt.ts";
import { type BudgetState, budgetShares } from "./budget-shares.ts";
import { isAgentStep } from "./engine-agent-step.ts";
import type { UsedUpLimit } from "./engine-limits.ts";
import { type EngineDraft, keyOf } from "./engine-plan.ts";
import type { GraphNode, WorkflowNode } from "./graph.ts";
import { firstLimit, type TimeLimit, timeLimitOf } from "./run-tree.ts";

/** A node that takes a share of the budget: a task, or a nested run. */
const takesShare = (
  node: GraphNode,
): node is Extract<GraphNode, { kind: "agent" }> | WorkflowNode =>
  isAgentStep(node) || node.kind === "workflow";

/** What an attempt has cost, and what it may still spend. */
function spending(draft: EngineDraft, attempt: Attempt) {
  const { tasks, nesting } = draft.view;
  const { by, state } = attempt;
  const idle = { costUsd: attempt.costUsd, promisedUsd: 0 };
  if (state === "ended") return idle;
  if (by?.kind === "task") {
    const task = tasks.get(by.id);
    if (!task) return idle;
    const { costUsd } = task;
    const rest = Task.isFinal(task.state)
      ? 0
      : Math.max(0, (task.budgetUsd ?? 0) - costUsd);
    return { costUsd, promisedUsd: rest };
  }
  // A nested run that was handed out in this step has no id yet.
  const fresh = draft.promised.get(keyOf(attempt));
  if (fresh !== undefined) return { ...idle, promisedUsd: fresh };
  const below = by?.kind === "run" ? nesting.below.get(by.id) : undefined;
  if (!below) return idle;
  const { costUsd, budgetUsd = 0, status } = below;
  const rest = status === "open" ? Math.max(0, budgetUsd - costUsd) : 0;
  return { costUsd, promisedUsd: rest };
}

/** What the run has spent, promised and still has to hand out. */
export function money(draft: EngineDraft): BudgetState {
  const { run, owner } = draft.view;
  let spentUsd = 0;
  let promisedUsd = 0;
  const waiting: BudgetState["waiting"][number][] = [];
  for (const attempt of draft.all()) {
    const spent = spending(draft, attempt);
    spentUsd += spent.costUsd;
    promisedUsd += spent.promisedUsd;
    // A step of the owner takes no share: its turns are paid by its task.
    const node = draft.node(attempt.node);
    if (attempt.state !== "waiting" || !takesShare(node)) continue;
    if (draft.standing(attempt)?.state === "waiting") continue;
    // The node's amount is for the whole list.
    const items = draft.executionOf(attempt)?.items?.length ?? 1;
    const budgetUsd =
      node.budgetUsd === undefined || attempt.item === undefined
        ? node.budgetUsd
        : Math.floor((node.budgetUsd * 100) / items + 1e-6) / 100;
    waiting.push({
      id: keyOf(attempt),
      ...(budgetUsd !== undefined && { budgetUsd }),
    });
  }
  return {
    ...(run.budgetUsd !== undefined && { budgetUsd: run.budgetUsd }),
    ...(owner?.leftUsd !== undefined && { taskRestUsd: owner.leftUsd }),
    spentUsd,
    promisedUsd,
    waiting,
  };
}

/** The share of one waiting attempt, or undefined when it has to wait. */
export function shareOf(draft: EngineDraft, attempt: Attempt) {
  const { shares } = budgetShares(money(draft));
  const share = shares.find((s) => s.id === keyOf(attempt));
  return share && !share.waits ? share : undefined;
}

export const PROMISED = "the money left is promised to steps that run";

/** The hours of the run, or of a run above that are over sooner. */
export function timeLimit(draft: EngineDraft): TimeLimit | undefined {
  const { startedAt } = draft.view.run;
  return firstLimit([
    timeLimitOf({ startedAt, state: draft.run }),
    draft.view.nesting.above?.deadline,
  ]);
}

export function usedUp(draft: EngineDraft): UsedUpLimit | undefined {
  const limit = timeLimit(draft);
  if (limit && draft.view.now > limit.at) return "hours";
  return budgetShares(money(draft)).ranOut ? "budget" : undefined;
}
