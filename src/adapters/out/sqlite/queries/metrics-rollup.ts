// The old entry of `GET /api/metrics`, until the routes ask the queries.
import type Database from "better-sqlite3";
import {
  type MetricsFilter,
  type MetricsResult,
  metricsRollup as rollUp,
} from "../../../../core/metrics/domain/model/metrics-rollup.ts";
import { parseScope } from "../../../../core/metrics/domain/model/metrics-scope.ts";
import {
  type MetricsTurnRow,
  metricsTurnRows,
} from "../../../../core/metrics/domain/model/metrics-turn.ts";
import type {
  MetricsQuery,
  MetricsTurnsQuery,
} from "../../../../ports/store/metrics.ts";
import { readFacts } from "./metrics-facts.ts";

export { TooManyBucketsError as TooManyBuckets } from "../../../../core/metrics/domain/errors/too-many-buckets.error.ts";
export { METRICS_BY } from "../../../../core/metrics/domain/model/metrics-rollup.ts";
export { METRICS_BUCKETS } from "../../../../core/metrics/domain/model/metrics-series.ts";
export type { MetricsFilter, MetricsResult, MetricsTurnRow };
export { parseScope };

export function metricsTurns(
  db: Database.Database,
  q: MetricsTurnsQuery,
): { rows: MetricsTurnRow[] } {
  const limit = q.limit ?? 50;
  const facts = readFacts(
    db,
    q.agent
      ? { kind: "agent", id: q.agent }
      : q.thread
        ? { kind: "thread", id: q.thread }
        : { kind: "all" },
    q.since,
    { limit, ...(q.thread && { thread: q.thread }) },
  );
  return { rows: metricsTurnRows(facts, limit) };
}

export function metricsRollup(
  db: Database.Database,
  q: MetricsQuery,
): MetricsResult {
  const scope = parseScope(q.scope) ?? { kind: "all" };
  const facts = readFacts(db, scope, q.since);
  return rollUp(facts, { ...q, scope }, Date.now());
}
