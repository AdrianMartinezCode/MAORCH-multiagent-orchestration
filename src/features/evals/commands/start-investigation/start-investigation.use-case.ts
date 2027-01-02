// An investigation is a task for eval-lead created as `human` (ADR 0173 §3):
// eval-lead accepts tasks from the human only, and a task of the reporter's or
// an `evals:` caller would count as a trial. It is made here and not by
// `create-task`, whose gate check is async and which a turn cannot wait for;
// like a run's end message it is an op the server applies itself. With the
// `workflow` tool offered, the task also gets its run of `eval-investigate`,
// and its first message holds the first step.

import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { TaskOpening } from "../../../../core/task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import { NoInvestigatorError } from "../../domain/errors/no-investigator.error.ts";
import {
  INVESTIGATOR,
  investigationBudget,
  investigationInput,
  investigationParameters,
  investigationRunInput,
} from "../../domain/model/investigation.ts";
import type { Report } from "../../domain/model/report.ts";
import type {
  StartedInvestigation,
  StartInvestigationPort,
} from "../../ports/in/start-investigation.port.ts";
import type { InvestigationRunGateway } from "../../ports/out/investigation-run.gateway.ts";
import type { StartInvestigationCommand } from "./start-investigation.command.ts";

/** Runs inside the caller's transaction. */
export class StartInvestigationUseCase implements StartInvestigationPort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly ids: Pick<IdGenerator, "taskId">,
    private readonly runs?: InvestigationRunGateway,
  ) {}

  execute({ report }: StartInvestigationCommand): StartedInvestigation {
    const spec = this.findAgent.execute(new FindAgentQuery(INVESTIGATOR));
    if (!spec) throw new NoInvestigatorError();
    const id = this.ids.taskId();
    const asRun = this.runs?.offered(INVESTIGATOR) === true;
    let workflowProblem: string | undefined;
    const opening = (): TaskOpening | undefined => {
      const started = this.runs?.start({
        agent: INVESTIGATOR,
        task: id,
        parameters: investigationParameters(report),
      });
      if (!started) return;
      if ("problem" in started) {
        workflowProblem = started.problem;
        return;
      }
      return {
        body: `${investigationRunInput(report)}\n\n${started.body}`,
        sent: (messageId) => started.delivered(messageId),
      };
    };
    const { queued } = this.applyTaskChanges.execute(
      new ApplyTaskChangesCommand([
        {
          op: "create",
          id,
          agent: INVESTIGATOR,
          // The same with a run or without one: what reads tasks reads this.
          input: investigationInput(report),
          requestedBy: "human",
          budgetUsd: investigationBudget(spec.maxBudgetUsd),
          ...(asRun && { opening }),
        },
      ]),
    );
    return {
      taskId: id,
      queued,
      ...(workflowProblem !== undefined && { workflowProblem }),
    };
  }
}
