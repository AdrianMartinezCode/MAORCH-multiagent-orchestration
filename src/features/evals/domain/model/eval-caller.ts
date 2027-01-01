// The requester of what a suite run asks for is `evals:<run>`.

const EVAL_CALLER = "evals:";

/** Whether the requester is an eval's: a trial, a judge or a check. */
export const isEvalCaller = (requester: string): boolean =>
  requester.startsWith(EVAL_CALLER);

/** What follows the prefix, the run id of a trial's caller; null for another requester. */
export const evalRunOf = (requester: string): string | null =>
  isEvalCaller(requester) ? requester.slice(EVAL_CALLER.length) : null;
