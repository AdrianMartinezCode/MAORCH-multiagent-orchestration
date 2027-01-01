import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { VersionMarker } from "../../domain/model/scorecard.ts";
import type { ReadTargetHistoriesQuery } from "../../queries/read-target-histories/read-target-histories.query.ts";

/** The commits of every target a scorecards request names, by folder. */
export interface ReadTargetHistoriesPort
  extends UseCase<
    ReadTargetHistoriesQuery,
    Promise<ReadonlyMap<string, VersionMarker[]>>
  > {}
