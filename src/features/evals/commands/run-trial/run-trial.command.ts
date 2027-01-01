import type { EvalCase } from "../../domain/model/case.ts";

export class RunTrialCommand {
  constructor(
    readonly runId: string,
    readonly target: string,
    readonly evalCase: EvalCase,
    readonly trial: number,
    /** What is left of the run's budget. */
    readonly leftUsd: number,
  ) {}
}
