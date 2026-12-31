// How a task relates to a caller, over its chain as `tasks.chain(id)` returns it:
// the task first, then the tasks above it.
import type { Caller } from "../../../domain/caller.ts";
import type { Task } from "./task.ts";

/** How a task relates to a caller (ADR 0090). */
export type TaskRelation = "own" | "below" | "other";

/**
 * `own` when the caller created the task, `below` when it created a task
 * above it (the task is part of its work), `other` otherwise; null when
 * there is no such task.
 */
export function taskRelation(
  chain: readonly Task[],
  caller: Caller,
): TaskRelation | null {
  if (!chain[0]) return null;
  if (chain[0].requestedBy === caller) return "own";
  return chain.some((t) => t.requestedBy === caller) ? "below" : "other";
}

/** How a reply reached a task its caller did not create (ADR 0114); undefined for its own caller or the human. */
export function replyVia(
  chain: readonly Task[],
  caller: Caller,
): string | undefined {
  if (caller === "human") return undefined;
  const relation = taskRelation(chain, caller);
  if (relation === "below") {
    const above = chain.find((t) => t.requestedBy === caller);
    return above ? `ancestor ${above.id}` : undefined;
  }
  return relation === "other" ? "manages_tasks" : undefined;
}
