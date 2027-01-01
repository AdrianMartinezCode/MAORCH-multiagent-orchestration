import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LabelQueueItem } from "../../domain/model/calibration.ts";
import type { ListLabelQueueQuery } from "../../queries/list-label-queue/list-label-queue.query.ts";

/** The judged items that wait for the human's label, in the queue's order. */
export interface ListLabelQueuePort
  extends UseCase<ListLabelQueueQuery, LabelQueueItem[]> {}
