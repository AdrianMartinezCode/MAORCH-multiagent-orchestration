// The body of `POST /api/gate/matrix`.
import { z } from "zod";
import { CompareActionsQuery } from "../../../../core/gate/queries/compare-actions/compare-actions.query.ts";
import { wrongGateBody } from "./gate-error.response.ts";

const NOT_OBJECT = "expected a JSON object";
const agents = { error: "agents must be a list of strings" };
const actions = { error: "actions must be a list of { label, term }" };

// The order of the keys is the order in which they are refused.
const schema = z.object(
  {
    agents: z.array(z.string(agents), agents).optional(),
    actions: z.array(
      z.object({ label: z.string(actions), term: z.string(actions) }, actions),
      actions,
    ),
    tainted: z.boolean({ error: "tainted must be a boolean" }).optional(),
    granted: z.boolean({ error: "granted must be a boolean" }).optional(),
  },
  { error: NOT_OBJECT },
);

export class CompareActionsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): CompareActionsRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongGateBody(parsed.error.issues[0]?.message ?? NOT_OBJECT);
    }
    return new CompareActionsRequest(parsed.data);
  }

  toQuery(): CompareActionsQuery {
    const { agents, actions, tainted, granted } = this.data;
    return new CompareActionsQuery({
      ...(agents && { agents }),
      actions,
      tainted: tainted === true,
      granted: granted === true,
    });
  }
}
