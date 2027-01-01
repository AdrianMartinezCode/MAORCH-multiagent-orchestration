import type { DryRunTranscript } from "../../domain/model/dry-run-report.ts";
import type { ReactionModel } from "../../domain/model/feedback-values.ts";

export class TryReactionReaderQuery {
  constructor(
    readonly transcripts: DryRunTranscript[],
    readonly model: ReactionModel,
  ) {}
}
