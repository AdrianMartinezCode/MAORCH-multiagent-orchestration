import type { RuleList } from "../../domain/model/rule-entity.ts";
import type { ListRulesPort } from "../../ports/in/list-rules.port.ts";
import type { RuleReader } from "../../ports/out/rule.reader.ts";
import type { ListRulesQuery } from "./list-rules.query.ts";

export class ListRulesUseCase implements ListRulesPort {
  constructor(
    private readonly rules: Pick<RuleReader, "version" | "entities">,
  ) {}

  execute(_query: ListRulesQuery): RuleList {
    return { version: this.rules.version(), entities: this.rules.entities() };
  }
}
