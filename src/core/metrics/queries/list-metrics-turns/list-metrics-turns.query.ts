export class ListMetricsTurnsQuery {
  constructor(
    readonly filter: {
      agent?: string;
      thread?: string;
      since?: string;
      /** Default 50. */
      limit?: number;
    },
  ) {}
}
