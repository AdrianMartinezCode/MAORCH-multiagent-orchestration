/** What a requester's judge tasks cost, and what its open ones may still cost. */
export type JudgeSpend = {
  /** Ended tasks: one that did not complete counts its whole budget. */
  spentUsd: number;
  /** The budgets of the tasks not ended yet. */
  openUsd: number;
};

/** A task not ended yet; only its requester may read or cancel it. */
export type OpenJudgeTask = { id: string; requestedBy: string };

/** A task that ended, whatever its end. */
export type EndedJudgeTask = OpenJudgeTask & { endedAt: string };

/** The judge tasks, read for the weekly judging (ADR 0227). */
export interface JudgeTaskReader {
  /** Over the tasks `requester` made at or after `since`. */
  spend(requester: string, since: string): JudgeSpend;
  /** The newest task of `agent` with this very input that has not ended. */
  openTask(agent: string, input: string): OpenJudgeTask | null;
  /** The newest ended task of `agent` with this input, made at or after `since`. */
  endedTask(agent: string, input: string, since: string): EndedJudgeTask | null;
}
