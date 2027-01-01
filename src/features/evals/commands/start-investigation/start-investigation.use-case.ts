// An investigation is a task for eval-lead created as `human` (ADR 0173 §3):
// eval-lead accepts tasks from the human only, and a task of the reporter's or
// an `evals:` caller would count as a trial. It is made here and not by
// `create-task`, whose gate check is async and which a turn cannot wait for;
// like a run's end message it is an op the server applies itself.

import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import { NoInvestigatorError } from "../../domain/errors/no-investigator.error.ts";
import {
  INVESTIGATOR,
  investigationBudget,
  investigationInput,
} from "../../domain/model/investigation.ts";
import type { StartInvestigationPort } from "../../ports/in/start-investigation.port.ts";
import type { StartInvestigationCommand } from "./start-investigation.command.ts";

export class StartInvestigationUseCase implements StartInvestigationPort {
  constructor(
    private readonly findAgent: FindAgentPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly ids: Pick<IdGenerator, "taskId">,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  execute({ report }: StartInvestigationCommand): { taskId: string } {
    const spec = this.findAgent.execute(new FindAgentQuery(INVESTIGATOR));
    if (!spec) throw new NoInvestigatorError();
    const id = this.ids.taskId();
    const { queued } = this.unitOfWork.run(() =>
      this.applyTaskChanges.execute(
        new ApplyTaskChangesCommand([
          {
            op: "create",
            id,
            agent: INVESTIGATOR,
            input: investigationInput(report),
            requestedBy: "human",
            budgetUsd: investigationBudget(spec.maxBudgetUsd),
          },
        ]),
      ),
    );
    for (const message of queued) {
      this.events.publish({ type: "message_queued", message });
    }
    return { taskId: id };
  }
}
