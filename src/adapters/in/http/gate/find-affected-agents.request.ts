// The query string of `GET /api/gate/rules/affected`: one of `rule` and `pred`.
import { z } from "zod";
import { FindAffectedAgentsQuery } from "../../../../core/gate/queries/find-affected-agents/find-affected-agents.query.ts";
import { wrongShape } from "../error.mapper.ts";

const schema = z
  .object({ rule: z.string().optional(), pred: z.string().optional() })
  .refine(({ rule, pred }) => (rule === undefined) !== (pred === undefined));

export class FindAffectedAgentsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(
    rule: string | undefined,
    pred: string | undefined,
  ): FindAffectedAgentsRequest {
    const parsed = schema.safeParse({ rule, pred });
    if (!parsed.success) throw wrongShape("give either rule or pred");
    return new FindAffectedAgentsRequest(parsed.data);
  }

  toQuery(): FindAffectedAgentsQuery {
    const { rule, pred } = this.data;
    return new FindAffectedAgentsQuery({
      ...(rule !== undefined && { rule }),
      ...(pred !== undefined && { pred }),
    });
  }
}
