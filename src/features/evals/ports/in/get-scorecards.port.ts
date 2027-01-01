import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ScorecardsView } from "../../domain/model/scorecard.ts";
import type { GetScorecardsQuery } from "../../queries/get-scorecards/get-scorecards.query.ts";

/** The scorecard of one target, or of every agent and team. */
export interface GetScorecardsPort
  extends UseCase<GetScorecardsQuery, ScorecardsView> {}
