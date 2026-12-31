import type { AgentId, TeamId } from "../../../agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../agent/domain/model/agent-spec.ts";
import type { Action, FeatureAction } from "../../domain/model/action.ts";
import type { GateInput } from "../../domain/model/gate-input.ts";
import type { GateResult } from "../../domain/model/gate-result.ts";

/**
 * The single place that decides what an agent may do (ADR 0004). The one
 * implementation is the Prolog gate in `src/adapters/out/swipl/gate.ts` (ADR 0034).
 */
export interface ActionPolicy {
  decide(input: GateInput): Promise<GateResult>;
}
