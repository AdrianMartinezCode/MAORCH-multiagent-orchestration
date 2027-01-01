// The requester of what a suite run asks for is `evals:<run>`.

import {
  EVAL_CALLER_PREFIX,
  isEvalCaller,
} from "../../../../core/shared/caller.ts";

/** What follows the prefix, the run id of a trial's caller; null for another requester. */
export const evalRunOf = (requester: string): string | null =>
  isEvalCaller(requester) ? requester.slice(EVAL_CALLER_PREFIX.length) : null;
