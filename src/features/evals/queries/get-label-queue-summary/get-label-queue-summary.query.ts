export class GetLabelQueueSummaryQuery {
  /** How many of the oldest items to list. */
  constructor(readonly limit?: number) {}
}
