import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LabelJob } from "../../domain/model/label-job.ts";
import type { CheckLabelAnswerQuery } from "../../queries/check-label-answer/check-label-answer.query.ts";

/**
 * The live job of the answer (none for a trial) and the rubric's current
 * version. Throws why the answer is refused.
 */
export interface CheckLabelAnswerPort
  extends UseCase<
    CheckLabelAnswerQuery,
    { job: LabelJob | null; currentSha: string }
  > {}
