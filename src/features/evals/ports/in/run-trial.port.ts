import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RunTrialCommand } from "../../commands/run-trial/run-trial.command.ts";
import type { Verdict } from "../../domain/model/stats.ts";

export type TrialOutcome = {
  verdict: Verdict;
  costUsd: number;
  /** The workspace kept because the trial did not pass. */
  kept?: string;
  /** A trial the cancel cut short: it counts in no rate. */
  dropped?: boolean;
};

export interface RunTrialPort
  extends UseCase<RunTrialCommand, Promise<TrialOutcome>> {}
