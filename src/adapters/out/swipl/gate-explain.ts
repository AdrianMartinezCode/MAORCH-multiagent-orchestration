import type {
  ActionError,
  ExplainRequest,
  Explanation,
  Matrix,
  MatrixRequest,
} from "../../../core/gate/domain/model/explanation.ts";
import type {
  Affected,
  Entity,
  EntitySummary,
  RulesVersion,
} from "../../../core/gate/domain/model/rule-entity.ts";

/**
 * Read-only evaluation of the gate and a view of its rules (ADR 0153). Nothing
 * here writes to the audit, the traces or the store; the engine's facts are
 * asserted, queried and cleared in one synchronous block.
 */
export interface GateExplainer {
  /** Throws `ActionInputError` or `UnknownGateAgentError`. */
  explain(req: ExplainRequest): Explanation;
  /** Throws `ActionInputError` or `MatrixTooLargeError`. */
  matrix(req: MatrixRequest): Matrix;
  version(): RulesVersion;
  entities(): EntitySummary[];
  entity(id: string): Entity | null;
  /** Agents a rule (by `rule` name, or `pred` as `name/arity`) applies to; null when no clause is found. */
  affected(query: { rule?: string; pred?: string }): Affected | null;
  /** The ids of the agents the engine knows. */
  agentIds(): string[];
}

export const MATRIX_MAX_AGENTS = 50;
export const MATRIX_MAX_ACTIONS = 40;
