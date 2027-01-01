// The metrics queries over a test's store, as `GET /api/metrics` asks them.
import type { SqliteDatabase } from "../../src/adapters/out/sqlite/sqlite-database.ts";
import type {
  MetricsFilter,
  MetricsResult,
} from "../../src/core/metrics/domain/model/metrics-rollup.ts";
import { parseScope } from "../../src/core/metrics/domain/model/metrics-scope.ts";
import type { MetricsTurnRow } from "../../src/core/metrics/domain/model/metrics-turn.ts";
import { ListMetricsTurnsQuery } from "../../src/core/metrics/queries/list-metrics-turns/list-metrics-turns.query.ts";
import { metricsModule } from "../../src/main/metrics.module.ts";
import { systemClock } from "../clock.ts";

const queries = (store: SqliteDatabase) =>
  metricsModule({
    reader: store.metricsReader,
    listAgentSpecs: { execute: () => [] },
    clock: systemClock,
  });

/** A roll-up with its scope as the query string writes it. */
export function metricsOf(
  store: SqliteDatabase,
  { scope, ...filter }: Omit<MetricsFilter, "scope"> & { scope?: string },
): MetricsResult {
  return queries(store).getMetrics.execute({
    filter: { ...filter, scope: parseScope(scope) ?? { kind: "all" } },
  });
}

export function metricsTurnsOf(
  store: SqliteDatabase,
  filter: ListMetricsTurnsQuery["filter"] = {},
): { rows: MetricsTurnRow[] } {
  return queries(store).listMetricsTurns.execute(
    new ListMetricsTurnsQuery(filter),
  );
}
