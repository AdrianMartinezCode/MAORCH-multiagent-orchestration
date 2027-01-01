// Stores a plan's draft as its next version (ADR 0120), at once and not at the
// turn's commit, so the planner hears what is wrong with it in the same turn.
// The same draft twice (a replayed turn) changes nothing.

import type { CheckAgentExistsPort } from "../../../../core/agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../../core/agent/queries/check-agent-exists/check-agent-exists.query.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RecordTaskEventCommand } from "../../../../core/task/commands/record-task-event/record-task-event.command.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import type { RecordTaskEventPort } from "../../../../core/task/ports/in/record-task-event.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { InvalidPlanError } from "../../domain/errors/invalid-plan.error.ts";
import {
  revisePlan,
  type StepStatus,
  type StoredPlan,
} from "../../domain/model/plan.ts";
import { approvalFor, checkPlan } from "../../domain/model/plan-check.ts";
import { sameAsRevision } from "../../domain/model/plan-draft.ts";
import {
  type PlanView,
  planView,
  stepAgent,
  stepStatuses,
} from "../../domain/model/plan-progress.ts";
import type {
  SetPlanPort,
  SetPlanResult,
} from "../../ports/in/set-plan.port.ts";
import type { PlanRepository } from "../../ports/out/plan.repository.ts";
import type { SetPlanCommand } from "./set-plan.command.ts";

export class SetPlanUseCase implements SetPlanPort {
  constructor(
    private readonly plans: Pick<PlanRepository, "get" | "addRevision">,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly recordTaskEvent: RecordTaskEventPort,
    private readonly agentExists: CheckAgentExistsPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: SetPlanCommand): SetPlanResult {
    const { taskId, workflow, settings, by, draft } = command;
    const plan = this.plans.get(taskId);
    const last = plan?.revisions.at(-1);
    if (plan && last && sameAsRevision(draft, last)) {
      return { outcome: "unchanged", view: this.view(plan, command) };
    }
    const statuses: Record<string, StepStatus> = {};
    if (plan) {
      for (const [id, s] of stepStatuses(plan, this.children(taskId))) {
        statuses[id] = s.status;
      }
    }
    const named = new Set(draft.steps.map((s) => stepAgent(s, settings)));
    const agents = new Set(
      [...named]
        .filter((id) => id !== undefined)
        .filter((id) =>
          this.agentExists.execute(new CheckAgentExistsQuery(id)),
        ),
    );
    const errors = checkPlan(draft, {
      settings,
      agents,
      ...(plan && { previous: plan }),
      statuses,
    });
    if (errors.length > 0) throw new InvalidPlanError(errors);
    const next = revisePlan(plan, {
      taskId,
      workflow,
      revision: { ...draft, by },
      approval: approvalFor(draft, settings, plan ?? undefined),
      at: new Date(this.clock.now()).toISOString(),
    });
    const stored = this.unitOfWork.run(() => {
      const saved = this.plans.addRevision(next);
      this.recordTaskEvent.execute(
        new RecordTaskEventCommand(taskId, "plan.updated", {
          version: saved.version,
          approval: saved.approval,
          by,
        }),
      );
      return saved;
    });
    return { outcome: "stored", view: this.view(stored, command) };
  }

  private children(taskId: string) {
    return this.listSubtasks.execute(new ListSubtasksQuery(taskId));
  }

  private view(plan: StoredPlan, { settings }: SetPlanCommand): PlanView {
    const [task] = this.findTaskChain.execute(
      new FindTaskChainQuery(plan.taskId),
    );
    return planView(plan, settings, {
      task,
      children: this.children(plan.taskId),
    });
  }
}
