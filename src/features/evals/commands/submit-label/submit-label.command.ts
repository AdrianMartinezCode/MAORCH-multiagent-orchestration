import type { LabelEvidence } from "../../domain/model/label.ts";

export class SubmitLabelCommand {
  constructor(
    /** The task the labeller works on; null outside a task. */
    readonly labelTaskId: string | null,
    readonly verdict: "pass" | "fail" | "unsure",
    readonly rationale: string,
    readonly evidence: LabelEvidence[],
    /** The labeller's model; null when its agent names none. */
    readonly model: string | null,
  ) {}
}
