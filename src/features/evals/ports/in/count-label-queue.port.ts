import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CountLabelQueueQuery } from "../../queries/count-label-queue/count-label-queue.query.ts";

/** How many items the queue holds; no task's rating is read. */
export interface CountLabelQueuePort
  extends UseCase<CountLabelQueueQuery, number> {}
