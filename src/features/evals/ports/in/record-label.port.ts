import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RecordLabelCommand } from "../../commands/record-label/record-label.command.ts";
import type { Split } from "../../domain/model/judge.ts";

/** The label of a person; answers the task's split. Throws LabelError. */
export interface RecordLabelPort
  extends UseCase<RecordLabelCommand, { split: Split }> {}
