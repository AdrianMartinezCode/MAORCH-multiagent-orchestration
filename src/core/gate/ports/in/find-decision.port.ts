import type { UseCase } from "../../../shared/use-case.ts";
import type { DecisionRecord } from "../../domain/model/decision-record.ts";
import type { FindDecisionQuery } from "../../queries/find-decision/find-decision.query.ts";

/** One decision; null when there is none. */
export interface FindDecisionPort
  extends UseCase<FindDecisionQuery, DecisionRecord | null> {}
