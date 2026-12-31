import type { UseCase } from "../../../shared/use-case.ts";
import type { InstanceMetrics } from "../../../turn/domain/model/instance-metrics.ts";
import type { GetThreadMetricsQuery } from "../../queries/get-thread-metrics/get-thread-metrics.query.ts";

/** What each agent instance in a thread used over its turns (ADR 0057). */
export interface GetThreadMetricsPort
  extends UseCase<GetThreadMetricsQuery, InstanceMetrics[]> {}
