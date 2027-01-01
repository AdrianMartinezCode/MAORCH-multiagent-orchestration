import type { UseCase } from "../../../shared/use-case.ts";
import type { MetricsTurnRow } from "../../domain/model/metrics-turn.ts";
import type { ListMetricsTurnsQuery } from "../../queries/list-metrics-turns/list-metrics-turns.query.ts";

/** Per-turn rows for an agent or thread, newest first. */
export interface ListMetricsTurnsPort
  extends UseCase<ListMetricsTurnsQuery, { rows: MetricsTurnRow[] }> {}
