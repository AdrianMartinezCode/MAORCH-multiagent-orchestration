// A plan as `set_plan` proposes it (ADR 0120), and whether it says anything new.

import { isDeepStrictEqual } from "node:util";
import type { PlanRevision, PlanStep } from "./plan.ts";

export type PlanDraft = {
  readonly size: string;
  readonly rationale: string;
  readonly risks: readonly string[];
  readonly steps: readonly PlanStep[];
  readonly reason?: string;
};

/** Whether `draft` is `revision` again, whatever its reason. */
export function sameAsRevision(
  draft: PlanDraft,
  revision: PlanRevision,
): boolean {
  return isDeepStrictEqual(
    {
      size: revision.size,
      rationale: revision.rationale,
      risks: revision.risks,
      steps: revision.steps,
    },
    {
      size: draft.size,
      rationale: draft.rationale,
      risks: draft.risks,
      steps: draft.steps,
    },
  );
}
