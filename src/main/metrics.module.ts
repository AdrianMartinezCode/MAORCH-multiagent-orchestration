// The metrics queries, built by hand (ADR 0206).

import type { ListAgentSpecsPort } from "../core/agent/ports/in/list-agent-specs.port.ts";
import type { GetMetricsPort } from "../core/metrics/ports/in/get-metrics.port.ts";
import type { ListMetricsTurnsPort } from "../core/metrics/ports/in/list-metrics-turns.port.ts";
import type { MetricsReader } from "../core/metrics/ports/out/metrics.reader.ts";
import { GetMetricsUseCase } from "../core/metrics/queries/get-metrics/get-metrics.use-case.ts";
import { ListMetricsTurnsUseCase } from "../core/metrics/queries/list-metrics-turns/list-metrics-turns.use-case.ts";
import type { Clock } from "../core/shared/clock.ts";

export type MetricsPorts = {
  getMetrics: GetMetricsPort;
  listMetricsTurns: ListMetricsTurnsPort;
};

export function metricsModule({
  reader,
  listAgentSpecs,
  clock,
}: {
  reader: MetricsReader;
  listAgentSpecs: ListAgentSpecsPort;
  clock: Pick<Clock, "now">;
}): MetricsPorts {
  return {
    getMetrics: new GetMetricsUseCase(reader, listAgentSpecs, clock),
    listMetricsTurns: new ListMetricsTurnsUseCase(reader),
  };
}
