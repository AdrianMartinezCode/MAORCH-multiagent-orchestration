import type { MetricsFilter } from "../../domain/model/metrics-rollup.ts";

export class GetMetricsQuery {
  constructor(readonly filter: MetricsFilter) {}
}
