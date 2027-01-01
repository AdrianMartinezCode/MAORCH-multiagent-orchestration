import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LabelQueueView } from "../../domain/model/label-queue.ts";
import type { GetLabelQueueSummaryQuery } from "../../queries/get-label-queue-summary/get-label-queue-summary.query.ts";

/** What the evals team reads of the label queue, without held-out tasks. */
export interface GetLabelQueueSummaryPort
  extends UseCase<GetLabelQueueSummaryQuery, LabelQueueView> {}
