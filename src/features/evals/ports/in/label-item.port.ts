import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LabelItemCommand } from "../../commands/label-item/label-item.command.ts";

/**
 * Labels one named item now, whatever the switch and the daily cap say. Throws
 * LabellingRefusedError, EvalItemRefusedError or NoLabellerError.
 */
export interface LabelItemPort
  extends UseCase<LabelItemCommand, { taskId: string }> {}
