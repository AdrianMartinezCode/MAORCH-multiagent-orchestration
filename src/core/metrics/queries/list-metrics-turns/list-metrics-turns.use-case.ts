import type { MetricsScope } from "../../domain/model/metrics-scope.ts";
import {
  type MetricsTurnRow,
  metricsTurnRows,
} from "../../domain/model/metrics-turn.ts";
import type { ListMetricsTurnsPort } from "../../ports/in/list-metrics-turns.port.ts";
import type { MetricsReader } from "../../ports/out/metrics.reader.ts";
import type { ListMetricsTurnsQuery } from "./list-metrics-turns.query.ts";

const DEFAULT_LIMIT = 50;

export class ListMetricsTurnsUseCase implements ListMetricsTurnsPort {
  constructor(private readonly metrics: MetricsReader) {}

  execute({ filter }: ListMetricsTurnsQuery): { rows: MetricsTurnRow[] } {
    const { agent, thread, since } = filter;
    const scope: MetricsScope = agent
      ? { kind: "agent", id: agent }
      : thread
        ? { kind: "thread", id: thread }
        : { kind: "all" };
    const limit = filter.limit ?? DEFAULT_LIMIT;
    const facts = this.metrics.read(scope, since, {
      limit,
      ...(thread && { thread }),
    });
    return { rows: metricsTurnRows(facts, limit) };
  }
}
