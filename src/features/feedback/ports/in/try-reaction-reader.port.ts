import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { DryRunReport } from "../../domain/model/dry-run-report.ts";
import type { TryReactionReaderQuery } from "../../queries/try-reaction-reader/try-reaction-reader.query.ts";

export interface TryReactionReaderPort
  extends UseCase<TryReactionReaderQuery, Promise<DryRunReport>> {}
