import type { UseCase } from "../../../shared/use-case.ts";
import type { Affected } from "../../domain/model/rule-entity.ts";
import type { FindAffectedAgentsQuery } from "../../queries/find-affected-agents/find-affected-agents.query.ts";

/** The agents a rule or predicate applies to; null when no clause is found. */
export interface FindAffectedAgentsPort
  extends UseCase<FindAffectedAgentsQuery, Affected | null> {}
