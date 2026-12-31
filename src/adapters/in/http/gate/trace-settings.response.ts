// The trace settings and what the store holds, as the page reads them.
import type { TraceSettingsView } from "../../../../contract/gate.ts";
import type { TraceSettingsReport } from "../../../../core/gate/domain/model/trace-settings.ts";

export type TraceSettingsResponse = TraceSettingsView;

export function traceSettingsResponse({
  settings,
  stats,
}: TraceSettingsReport): TraceSettingsResponse {
  const { bytes, traces, maxBytes, maxDays } = stats;
  return {
    ...settings,
    stats: { tracesBytes: bytes, traces, maxBytes, maxDays },
  };
}
