import type { UseCase } from "../../../shared/use-case.ts";
import type { Explanation } from "../../domain/model/explanation.ts";
import type { ReevaluateDecisionQuery } from "../../queries/reevaluate-decision/reevaluate-decision.query.ts";

/**
 * A decision evaluated again under the rules of now. Throws
 * DecisionNotFoundError or DecisionWithoutActionError.
 */
export interface ReevaluateDecisionPort
  extends UseCase<ReevaluateDecisionQuery, Explanation> {}
