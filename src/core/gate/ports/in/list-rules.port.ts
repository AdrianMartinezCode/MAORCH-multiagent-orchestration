import type { UseCase } from "../../../shared/use-case.ts";
import type { RuleList } from "../../domain/model/rule-entity.ts";
import type { ListRulesQuery } from "../../queries/list-rules/list-rules.query.ts";

/** The loaded rules: their version and entities. Throws RulesLoadError. */
export interface ListRulesPort extends UseCase<ListRulesQuery, RuleList> {}
