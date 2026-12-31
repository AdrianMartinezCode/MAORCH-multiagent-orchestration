import type { GateInput } from "../../domain/model/gate-input.ts";
import type { GateResult } from "../../domain/model/gate-result.ts";

/**
 * The single place that decides what an agent may do (ADR 0004). The one
 * implementation is the Prolog gate in `src/adapters/out/swipl/` (ADR 0034).
 */
export interface ActionPolicy {
  decide(input: GateInput): Promise<GateResult>;
}
