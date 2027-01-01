import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ProposeChangesCommand } from "../../commands/propose-changes/propose-changes.command.ts";
import type { ProposedTasks } from "../../domain/model/proposal.ts";

/** Records an allowed batch and answers the task changes the turn queues. */
export interface ProposeChangesPort
  extends UseCase<ProposeChangesCommand, ProposedTasks> {}
