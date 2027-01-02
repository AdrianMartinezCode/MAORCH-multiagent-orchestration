import type { EvalResult } from "../../domain/model/eval-result.ts";
import type { EvalRun, EvalRunWait } from "../../domain/model/eval-run.ts";

export interface EvalRunRepository {
  create(run: EvalRun): void;
  finish(
    id: string,
    end: { status: string; costUsd: number; endedAt: string },
  ): void;
  /** Every run whose status is still `running`. */
  running(): EvalRun[];
  /** Marks a run `interrupted`: its process died before it finished. */
  interrupt(id: string, endedAt: string): void;
  get(id: string): EvalRun | null;
  /** Records that the run's end is to be told in a thread. */
  addWait(wait: EvalRunWait): void;
  /** Removes and returns the run's wait; null when it was told already or never asked for. */
  takeWait(runId: string): EvalRunWait | null;
  /** The waits not told yet, of one thread or of all. */
  waits(thread?: string): EvalRunWait[];
  /** Runs, newest first, of one target or of all. */
  list(target?: string): EvalRun[];
  addResult(result: EvalResult): void;
  /** A run's results, by trial then dimension. */
  results(runId: string): EvalResult[];
  /** Writes what the team concluded from a run (`eval_runs.conclusions`). */
  setConclusions(runId: string, text: string): void;
  /** When each run started and what it cost, oldest first, from `since` (an ISO time) on. */
  costs(since?: string): { startedAt: string; costUsd: number }[];
}
