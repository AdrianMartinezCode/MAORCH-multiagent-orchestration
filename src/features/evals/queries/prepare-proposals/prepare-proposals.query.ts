import type { CaseChanges } from "../../domain/model/case-changes.ts";
import type { ProposedChange } from "../../domain/model/proposal.ts";

export class PrepareProposalsQuery {
  constructor(
    readonly proposals: readonly ProposedChange[],
    readonly caseChanges?: CaseChanges,
  ) {}
}
