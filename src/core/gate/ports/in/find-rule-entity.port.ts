import type { UseCase } from "../../../shared/use-case.ts";
import type { Entity } from "../../domain/model/rule-entity.ts";
import type { FindRuleEntityQuery } from "../../queries/find-rule-entity/find-rule-entity.query.ts";

/** One entity of the rules; null when there is none. */
export interface FindRuleEntityPort
  extends UseCase<FindRuleEntityQuery, Entity | null> {}
