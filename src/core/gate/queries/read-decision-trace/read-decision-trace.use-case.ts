import { DecisionNotFoundError } from "../../domain/errors/decision-not-found.error.ts";
import type { DecisionTrace } from "../../domain/model/decision-record.ts";
import type { Trace } from "../../domain/model/gate-trace.ts";
import { TraceSettings } from "../../domain/model/trace-settings.ts";
import type { ReadDecisionTracePort } from "../../ports/in/read-decision-trace.port.ts";
import type { DecisionReader } from "../../ports/out/decision.reader.ts";
import type { GateTraceRepository } from "../../ports/out/gate-trace.repository.ts";
import type { TraceSettingsRepository } from "../../ports/out/trace-settings.repository.ts";
import type { ReadDecisionTraceQuery } from "./read-decision-trace.query.ts";

export class ReadDecisionTraceUseCase implements ReadDecisionTracePort {
  constructor(
    private readonly decisions: Pick<DecisionReader, "find">,
    private readonly traces: Pick<GateTraceRepository, "read">,
    private readonly traceSettings: Pick<TraceSettingsRepository, "get">,
  ) {}

  execute({ id }: ReadDecisionTraceQuery): DecisionTrace {
    const decision = this.decisions.find(id);
    if (!decision) throw new DecisionNotFoundError(id);
    const json =
      decision.traceId === null ? null : this.traces.read(decision.traceId);
    if (json === null) {
      return {
        kind: "not_recorded",
        mode: TraceSettings.modeFor(this.traceSettings.get(), decision.agent),
      };
    }
    const trace: Trace = JSON.parse(json);
    return { kind: "recorded", trace: { ...trace, decisionId: decision.id } };
  }
}
