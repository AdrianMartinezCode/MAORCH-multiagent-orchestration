import type { UseCase } from "../../../shared/use-case.ts";
import type { DecisionTrace } from "../../domain/model/decision-record.ts";
import type { ReadDecisionTraceQuery } from "../../queries/read-decision-trace/read-decision-trace.query.ts";

/** A decision's trace, or why there is none. Throws DecisionNotFoundError. */
export interface ReadDecisionTracePort
  extends UseCase<ReadDecisionTraceQuery, DecisionTrace> {}
