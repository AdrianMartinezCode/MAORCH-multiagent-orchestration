import type { UseCase } from "../../../shared/use-case.ts";
import type { MetricsResult } from "../../domain/model/metrics-rollup.ts";
import type { GetMetricsQuery } from "../../queries/get-metrics/get-metrics.query.ts";

/** Turns, attempts, failures and cost rolled up by agent, thread, task or model. */
export interface GetMetricsPort
  extends UseCase<GetMetricsQuery, MetricsResult> {}
