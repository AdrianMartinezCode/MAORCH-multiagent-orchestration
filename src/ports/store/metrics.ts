import type {
  MetricsBy,
  MetricsResult,
} from "../../core/metrics/domain/model/metrics-rollup.ts";
import type { MetricsBucket } from "../../core/metrics/domain/model/metrics-series.ts";
import type { MetricsTurnRow } from "../../core/metrics/domain/model/metrics-turn.ts";

export type { MetricsBucket, MetricsBy, MetricsResult, MetricsTurnRow };

export type MetricsQuery = {
  by: MetricsBy;
  /** `all` (default), `thread:<id>`, `agent:<id>` or `task:<id>`. */
  scope?: string;
  since?: string;
  bucket?: MetricsBucket;
};

export type MetricsTurnsQuery = {
  agent?: string;
  thread?: string;
  since?: string;
  limit?: number;
};

export interface MetricsQueries {
  metrics(query: MetricsQuery): MetricsResult;
  metricsTurns(query: MetricsTurnsQuery): { rows: MetricsTurnRow[] };
}
