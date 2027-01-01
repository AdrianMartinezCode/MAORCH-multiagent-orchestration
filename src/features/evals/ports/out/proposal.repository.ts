import type {
  Proposal,
  ProposalOutcome,
  ProposalStatus,
} from "../../domain/model/proposal.ts";

export interface ProposalRepository {
  add(proposal: Proposal): void;
  get(id: string): Proposal | null;
  /** Sets the status, the run that decided it and the outcome text. */
  setOutcome(id: string, outcome: ProposalOutcome): void;
  /** Proposals, newest first. */
  list(filter?: { target?: string; status?: ProposalStatus }): Proposal[];
}
