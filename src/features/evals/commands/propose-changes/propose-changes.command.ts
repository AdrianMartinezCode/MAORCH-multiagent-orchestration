import type { Caller } from "../../../../core/shared/caller.ts";
import type { newTaskBudget } from "../../../../core/task/domain/model/task-budget.ts";
import type { CaseChanges } from "../../domain/model/case-changes.ts";
import type { ProposedChange } from "../../domain/model/proposal.ts";

export class ProposeChangesCommand {
  constructor(
    /** What `prepare-proposals` answered; without its hash and leads it was not prepared. */
    readonly batch: {
      proposals: readonly ProposedChange[];
      caseChanges?: CaseChanges;
      hash?: string;
    },
    /** What each lead's task is made with. */
    readonly base: {
      requestedBy: Caller;
      parentTaskId?: string;
      replyThread?: string;
      cause?: string;
    },
    /** Whether a grant of the human allowed this call. */
    readonly approved: boolean,
    /** The tasks made earlier in this turn: queued, not yet stored. */
    readonly madeThisTurn: readonly string[],
    /** What the budget of a new task is worked out from, beside its agent's cap. */
    readonly budgetFacts: Parameters<typeof newTaskBudget>[1],
  ) {}
}
