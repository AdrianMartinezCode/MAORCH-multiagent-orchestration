// `conclude_run` (ADR 0162 §6, E4): writes the run's conclusions; with a
// proposal it also records the outcome: the status, this run as its `after_run`
// and the conclusions as the text. Nothing is written when the run or the
// proposal is missing.

import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ConcludedRunNotFoundError } from "../../domain/errors/concluded-run-not-found.error.ts";
import { ProposalNotFoundError } from "../../domain/errors/proposal-not-found.error.ts";
import type { ConcludeEvalRunPort } from "../../ports/in/conclude-eval-run.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { ProposalRepository } from "../../ports/out/proposal.repository.ts";
import type { ConcludeEvalRunCommand } from "./conclude-eval-run.command.ts";

export class ConcludeEvalRunUseCase implements ConcludeEvalRunPort {
  constructor(
    private readonly evalRuns: Pick<
      EvalRunRepository,
      "get" | "setConclusions"
    >,
    private readonly evalProposals: Pick<
      ProposalRepository,
      "get" | "setOutcome"
    >,
    private readonly clock: Pick<Clock, "now">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ runId, conclusions, proposal }: ConcludeEvalRunCommand): {
    runId: string;
    proposalId?: string;
    status?: string;
  } {
    if (!this.evalRuns.get(runId)) throw new ConcludedRunNotFoundError(runId);
    if (proposal && !this.evalProposals.get(proposal.id)) {
      throw new ProposalNotFoundError(proposal.id);
    }
    return this.unitOfWork.run(() => {
      this.evalRuns.setConclusions(runId, conclusions);
      if (!proposal) return { runId };
      this.evalProposals.setOutcome(proposal.id, {
        status: proposal.outcome,
        afterRun: runId,
        outcome: conclusions,
        updatedAt: new Date(this.clock.now()).toISOString(),
      });
      return { runId, proposalId: proposal.id, status: proposal.outcome };
    });
  }
}
