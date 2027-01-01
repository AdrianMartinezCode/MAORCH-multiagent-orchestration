import type { VersionMarker } from "../../domain/model/scorecard.ts";
import type { ScorecardsRequest } from "../../domain/model/scorecard-targets.ts";

export class GetScorecardsQuery {
  constructor(
    readonly request: ScorecardsRequest = {},
    /**
     * The commits by folder that `read-target-histories` answered for the same
     * request; `"none"` for scorecards with no version markers. Without it the
     * query reads them itself.
     */
    readonly histories?: ReadonlyMap<string, VersionMarker[]> | "none",
  ) {}
}
