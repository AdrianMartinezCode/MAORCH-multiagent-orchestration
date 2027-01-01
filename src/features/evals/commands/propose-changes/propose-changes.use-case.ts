// After the gate's allow of `propose_change`: records each proposal as
// `approved` and answers the task for its owning lead, and one task for ops that
// lands the case changes, unless the commit already has one (`landingState` then
// says what became of it). It creates no task: the turn queues what it answers.

import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { newTaskBudget } from "../../../../core/task/domain/model/task-budget.ts";
import type { TaskChange } from "../../../../core/task/domain/model/task-change.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import {
  LANDING_BUDGET_USD,
  landingInput,
  landingTaskId,
} from "../../domain/model/landing-task.ts";
import {
  approvedProposal,
  FALLBACK_LEAD,
  leadTaskInput,
  type ProposedTasks,
} from "../../domain/model/proposal.ts";
import type { ProposeChangesPort } from "../../ports/in/propose-changes.port.ts";
import type { ProposalRepository } from "../../ports/out/proposal.repository.ts";
import type { ProposeChangesCommand } from "./propose-changes.command.ts";

export class ProposeChangesUseCase implements ProposeChangesPort {
  constructor(
    private readonly evalProposals: Pick<ProposalRepository, "add">,
    private readonly findAgent: FindAgentPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly ids: Pick<IdGenerator, "uuid" | "taskId">,
    private readonly clock: Pick<Clock, "now">,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: ProposeChangesCommand): ProposedTasks {
    // Every proposal of the batch is recorded, or none.
    return this.unitOfWork.run(() => this.record(command));
  }

  private record(command: ProposeChangesCommand): ProposedTasks {
    const { batch, base, approved } = command;
    const { caseChanges } = batch;
    const led = batch.proposals.flatMap((p) =>
      p.lead === undefined ? [] : [{ p, lead: p.lead }],
    );
    const commit = caseChanges?.commit;
    if (
      batch.hash === undefined ||
      led.length !== batch.proposals.length ||
      (caseChanges && commit === undefined)
    ) {
      throw new Error(
        "propose_change was not prepared: no hash or a proposal has no lead",
      );
    }
    const now = new Date(this.clock.now()).toISOString();
    const proposalIds: string[] = [];
    const ops: TaskChange[] = [];
    for (const { p, lead } of led) {
      const id = this.ids.uuid();
      const taskId = this.ids.taskId();
      this.evalProposals.add(approvedProposal(p, { id, taskId }, now));
      const budgetUsd = newTaskBudget(
        this.findAgent.execute(new FindAgentQuery(lead))?.maxBudgetUsd,
        command.budgetFacts,
      );
      ops.push({
        op: "create",
        id: taskId,
        agent: lead,
        input: leadTaskInput(id, p),
        ...base,
        ...(budgetUsd !== undefined && { budgetUsd }),
      });
      proposalIds.push(id);
    }
    if (!caseChanges || commit === undefined) return { proposalIds, ops };
    // `human`: ops takes tasks from the human and outside sessions only. No
    // parent, reply thread or cause, so no agent hears of it.
    const landingTask = landingTaskId(commit);
    const landingState = this.stateOf(landingTask, command.madeThisTurn);
    if (landingState !== undefined) {
      return { proposalIds, ops, landingTask, landingState };
    }
    ops.push({
      op: "create",
      id: landingTask,
      agent: FALLBACK_LEAD,
      input: landingInput(caseChanges, approved),
      requestedBy: "human",
      budgetUsd: LANDING_BUDGET_USD,
    });
    return { proposalIds, ops, landingTask };
  }

  /** A task's state, or undefined when there is none. */
  private stateOf(
    id: string,
    madeThisTurn: readonly string[],
  ): string | undefined {
    // A task made earlier in this turn is queued, not yet stored.
    if (madeThisTurn.includes(id)) return "submitted";
    return this.findTaskChain.execute(new FindTaskChainQuery(id))[0]?.state;
  }
}
