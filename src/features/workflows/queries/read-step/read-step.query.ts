import type { Caller } from "../../../../core/shared/caller.ts";
import type { StepAsk } from "../../domain/model/step-read.ts";

export class ReadStepQuery {
  constructor(
    readonly runId: string,
    readonly by: Caller,
    /** The task an agent looks from. */
    readonly task: string | undefined,
    readonly ask: StepAsk,
  ) {}
}
