import type { ListAgentSpecsPort } from "../../../agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { Clock } from "../../../shared/clock.ts";
import {
  type MetricsResult,
  metricsRollup,
} from "../../domain/model/metrics-rollup.ts";
import type { GetMetricsPort } from "../../ports/in/get-metrics.port.ts";
import type { MetricsReader } from "../../ports/out/metrics.reader.ts";
import type { GetMetricsQuery } from "./get-metrics.query.ts";

export class GetMetricsUseCase implements GetMetricsPort {
  constructor(
    private readonly metrics: MetricsReader,
    private readonly listAgentSpecs: ListAgentSpecsPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ filter }: GetMetricsQuery): MetricsResult {
    const facts = this.metrics.read(filter.scope, filter.since);
    const result = metricsRollup(facts, filter, this.clock.now());
    return filter.by === "agent" ? this.withConfigured(result) : result;
  }

  /** Each row of an agent also names the `model:` its spec writes (a chain stays a chain). */
  private withConfigured(result: MetricsResult): MetricsResult {
    // Core's agents and each plugin's; a broken agent.md is left out, not fatal.
    const configured = new Map<string, string>();
    for (const { id, model } of this.listAgentSpecs.execute(
      new ListAgentSpecsQuery(),
    )) {
      if (model) configured.set(id, model);
    }
    return {
      ...result,
      rows: result.rows.map((row) => {
        const model = configured.get(row.key);
        return model === undefined ? row : { ...row, configured: model };
      }),
    };
  }
}
