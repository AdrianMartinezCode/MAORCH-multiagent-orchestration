import type { UseCase } from "../../../shared/use-case.ts";
import type { DecisionPage } from "../../domain/model/decision-record.ts";
import type { ListDecisionsQuery } from "../../queries/list-decisions/list-decisions.query.ts";

/** A page of the audited decisions, newest first. */
export interface ListDecisionsPort
  extends UseCase<ListDecisionsQuery, DecisionPage> {}
