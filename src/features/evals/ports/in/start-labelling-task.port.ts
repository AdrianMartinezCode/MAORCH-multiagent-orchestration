import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { StartLabellingTaskCommand } from "../../commands/start-labelling-task/start-labelling-task.command.ts";

/** Makes the labeller's task and its job. Throws NoLabellerError. */
export interface StartLabellingTaskPort
  extends UseCase<StartLabellingTaskCommand, { taskId: string }> {}
