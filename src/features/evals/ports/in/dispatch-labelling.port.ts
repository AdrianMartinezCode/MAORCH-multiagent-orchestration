import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { DispatchLabellingCommand } from "../../commands/dispatch-labelling/dispatch-labelling.command.ts";

/** One round of the labelling dispatcher. */
export interface DispatchLabellingPort
  extends UseCase<DispatchLabellingCommand, void> {}
