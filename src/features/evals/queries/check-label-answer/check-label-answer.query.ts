import type { LabelEvidence } from "../../domain/model/label.ts";

export class CheckLabelAnswerQuery {
  constructor(
    readonly labelTaskId: string | null,
    readonly evidence: LabelEvidence[],
  ) {}
}
