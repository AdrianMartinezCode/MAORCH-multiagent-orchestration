import type {
  ExplainRequest,
  Explanation,
  Matrix,
  MatrixRequest,
} from "../../domain/model/explanation.ts";

/**
 * Evaluates an action nobody asked for, against the rules of now (ADR 0153).
 * Read-only: it writes no audit entry and no trace.
 */
export interface ExplainedActionPolicy {
  /** Throws `ActionInputError`, `UnknownGateAgentError` or `RulesLoadError`. */
  explain(request: ExplainRequest): Explanation;
  /**
   * Every action for every agent of the request, whose size the caller has
   * checked. Throws as `explain` does.
   */
  compare(request: Required<MatrixRequest>): Matrix;
}
