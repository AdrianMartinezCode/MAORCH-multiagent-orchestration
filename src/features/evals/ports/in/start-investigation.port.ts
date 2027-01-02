import type { Message } from "../../../../core/message/domain/model/message.ts";
import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { StartInvestigationCommand } from "../../commands/start-investigation/start-investigation.command.ts";

export type StartedInvestigation = {
  readonly taskId: string;
  /** For the caller to announce after its commit. */
  readonly queued: readonly Message[];
  /** Why there is a task and no run, when a run was due. */
  readonly workflowProblem?: string;
};

/** Makes the task that investigates a report, in the caller's transaction. */
export interface StartInvestigationPort
  extends UseCase<StartInvestigationCommand, StartedInvestigation> {}
