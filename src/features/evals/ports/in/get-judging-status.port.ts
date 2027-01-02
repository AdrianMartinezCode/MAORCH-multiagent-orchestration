import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { JudgingStatus } from "../../domain/model/judge-week.ts";
import type { GetJudgingStatusQuery } from "../../queries/get-judging-status/get-judging-status.query.ts";

export interface GetJudgingStatusPort
  extends UseCase<GetJudgingStatusQuery, JudgingStatus> {}
