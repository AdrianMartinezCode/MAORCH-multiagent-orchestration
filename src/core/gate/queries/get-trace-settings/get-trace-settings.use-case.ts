import type { TraceSettingsReport } from "../../domain/model/trace-settings.ts";
import type { GetTraceSettingsPort } from "../../ports/in/get-trace-settings.port.ts";
import type { GateTraceRepository } from "../../ports/out/gate-trace.repository.ts";
import type { TraceSettingsRepository } from "../../ports/out/trace-settings.repository.ts";
import type { GetTraceSettingsQuery } from "./get-trace-settings.query.ts";

export class GetTraceSettingsUseCase implements GetTraceSettingsPort {
  constructor(
    private readonly traceSettings: Pick<TraceSettingsRepository, "get">,
    private readonly traces: Pick<GateTraceRepository, "stats" | "limits">,
  ) {}

  execute(_query: GetTraceSettingsQuery): TraceSettingsReport {
    const { traces, bytes } = this.traces.stats();
    const settings = this.traceSettings.get();
    const { maxBytes, maxDays } = this.traces.limits();
    return { settings, stats: { traces, bytes, maxBytes, maxDays } };
  }
}
