// The `:entity` of `GET /api/gate/rules/:entity`.
import { z } from "zod";
import { FindRuleEntityQuery } from "../../../../core/gate/queries/find-rule-entity/find-rule-entity.query.ts";

const schema = z.string();

export class FindRuleEntityRequest {
  private constructor(private readonly id: string) {}

  static parse(entity: string): FindRuleEntityRequest {
    return new FindRuleEntityRequest(schema.parse(entity));
  }

  toQuery(): FindRuleEntityQuery {
    return new FindRuleEntityQuery(this.id);
  }
}
