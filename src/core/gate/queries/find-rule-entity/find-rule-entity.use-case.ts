import type { Entity } from "../../domain/model/rule-entity.ts";
import type { FindRuleEntityPort } from "../../ports/in/find-rule-entity.port.ts";
import type { RuleReader } from "../../ports/out/rule.reader.ts";
import type { FindRuleEntityQuery } from "./find-rule-entity.query.ts";

export class FindRuleEntityUseCase implements FindRuleEntityPort {
  constructor(private readonly rules: Pick<RuleReader, "entity">) {}

  execute({ id }: FindRuleEntityQuery): Entity | null {
    return this.rules.entity(id);
  }
}
