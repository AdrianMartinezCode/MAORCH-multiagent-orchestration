// What `propose_change` checks before the gate (ADR 0162 §6): each target,
// evidence run and the case changes' branch, and what the gate needs: every
// proposal's owning lead, the sorted distinct leads, the branch's commit and a
// hash of the payload. Case changes alone are refused for a commit the human
// already rejected: the gate would let them land unasked.

import type { ListRejectedApprovalsPort } from "../../../../core/approval/ports/in/list-rejected-approvals.port.ts";
import { ListRejectedApprovalsQuery } from "../../../../core/approval/queries/list-rejected-approvals/list-rejected-approvals.query.ts";
import { ProposalRefusedError } from "../../domain/errors/proposal-refused.error.ts";
import {
  type CaseChanges,
  caseRefusal,
  pinCaseChanges,
} from "../../domain/model/case-changes.ts";
import {
  holdsCommit,
  type PreparedBatch,
  type ProposedChange,
  preparedFields,
  rejectedCommitProblem,
} from "../../domain/model/proposal.ts";
import type { FindTargetPort } from "../../ports/in/find-target.port.ts";
import type { PrepareProposalsPort } from "../../ports/in/prepare-proposals.port.ts";
import type { CaseBranchGateway } from "../../ports/out/case-branch.gateway.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import { FindTargetQuery } from "../find-target/find-target.query.ts";
import type { PrepareProposalsQuery } from "./prepare-proposals.query.ts";

export class PrepareProposalsUseCase implements PrepareProposalsPort {
  constructor(
    private readonly findTarget: FindTargetPort,
    private readonly evalRuns: Pick<EvalRunRepository, "get">,
    private readonly caseBranch: CaseBranchGateway,
    private readonly listRejectedApprovals: ListRejectedApprovalsPort,
  ) {}

  execute(query: PrepareProposalsQuery): PreparedBatch {
    const proposals = query.proposals.map((p) => this.checked(p));
    const caseChanges =
      query.caseChanges && this.pinned(query.caseChanges, proposals.length);
    return {
      proposals,
      ...(caseChanges && { caseChanges }),
      ...preparedFields(proposals, caseChanges),
    };
  }

  /** The proposal with its owning lead, its target and evidence runs existing. */
  private checked(p: ProposedChange): ProposedChange {
    const owner = this.findTarget.execute(new FindTargetQuery(p.target));
    if (!owner) {
      throw new ProposalRefusedError(`no agent or team '${p.target}'`);
    }
    const missing = p.evidenceRuns.find((r) => this.evalRuns.get(r) === null);
    if (missing !== undefined) {
      throw new ProposalRefusedError(`no run ${missing}`);
    }
    return { ...p, lead: owner.lead };
  }

  private pinned(asked: CaseChanges, proposals: number): CaseChanges {
    const pinned = pinCaseChanges(asked, this.caseBranch.changes(asked.branch));
    if ("error" in pinned) throw new ProposalRefusedError(pinned.error);
    const { commit } = pinned.caseChanges;
    for (const path of pinned.toParse) {
      const problem = this.caseBranch.contentError(commit, path);
      if (problem !== null) {
        throw new ProposalRefusedError(caseRefusal(problem));
      }
    }
    if (proposals === 0 && this.rejected(commit)) {
      throw new ProposalRefusedError(rejectedCommitProblem(commit));
    }
    return pinned.caseChanges;
  }

  private rejected(commit: string): boolean {
    return this.listRejectedApprovals
      .execute(new ListRejectedApprovalsQuery())
      .some(
        (a) => a.action === "propose_change" && holdsCommit(a.args, commit),
      );
  }
}
