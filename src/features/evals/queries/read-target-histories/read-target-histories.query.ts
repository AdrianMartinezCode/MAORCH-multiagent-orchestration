import type { ScorecardsRequest } from "../../domain/model/scorecard-targets.ts";

export class ReadTargetHistoriesQuery {
  constructor(readonly request: ScorecardsRequest = {}) {}
}
