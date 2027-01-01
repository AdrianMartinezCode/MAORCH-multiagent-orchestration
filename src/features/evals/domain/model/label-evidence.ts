// Whether the evidence of a labeller's answer holds (L2). Pure: the item, which
// tasks are under it and how many steps each has are given.
import type { LabelEvidence } from "./label.ts";

/** Why a piece of evidence does not hold for the item; null when all do. */
export function wrongEvidence(
  item: { result: string },
  /** The step count of the item's task and of those under it the evidence names. */
  stepCounts: ReadonlyMap<string, number>,
  evidence: readonly LabelEvidence[],
): string | null {
  for (const e of evidence) {
    if (e.kind === "result" && !item.result.includes(e.quote)) {
      return `the item's result does not hold the quote "${e.quote}"`;
    }
    if (e.kind !== "step") continue;
    const steps = stepCounts.get(e.taskId);
    if (steps === undefined) {
      return `task ${e.taskId} is not the item's task or one under it`;
    }
    if (e.step >= steps) return `task ${e.taskId} has no step ${e.step}`;
  }
  return null;
}
