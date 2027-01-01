// The body of `POST /api/gate/explain`.
import { z } from "zod";
import { ExplainActionQuery } from "../../../../core/gate/queries/explain-action/explain-action.query.ts";
import { wrongGateBody } from "./gate-error.response.ts";

const NOT_OBJECT = "expected a JSON object";
const names = { error: "agent and action must be strings" };
const facts = { error: "facts must be a list of strings" };
const mods = {
  error: "agentFacts must be { add?: string[], remove?: string[] }",
};
const list = (text: { error: string }) => z.array(z.string(text), text);

// The order of the keys is the order in which they are refused.
const schema = z.object(
  {
    agent: z.string(names),
    action: z.string(names),
    facts: list(facts).optional(),
    agentFacts: z
      .object(
        { add: list(mods).optional(), remove: list(mods).optional() },
        mods,
      )
      .optional(),
    tainted: z.boolean({ error: "tainted must be a boolean" }).optional(),
    granted: z.boolean({ error: "granted must be a boolean" }).optional(),
  },
  { error: NOT_OBJECT },
);

export class ExplainActionRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(body: unknown): ExplainActionRequest {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw wrongGateBody(parsed.error.issues[0]?.message ?? NOT_OBJECT);
    }
    return new ExplainActionRequest(parsed.data);
  }

  toQuery(): ExplainActionQuery {
    const { agent, action, facts, agentFacts, tainted, granted } = this.data;
    const { add, remove } = agentFacts ?? {};
    return new ExplainActionQuery({
      agent,
      action,
      ...(facts && { facts }),
      ...(agentFacts && {
        agentFacts: { ...(add && { add }), ...(remove && { remove }) },
      }),
      ...(tainted !== undefined && { tainted }),
      ...(granted !== undefined && { granted }),
    });
  }
}
