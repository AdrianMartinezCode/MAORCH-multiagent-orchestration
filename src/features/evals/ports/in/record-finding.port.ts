import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RecordFindingCommand } from "../../commands/record-finding/record-finding.command.ts";

export interface RecordFindingPort
  extends UseCase<RecordFindingCommand, { id: string }> {}
