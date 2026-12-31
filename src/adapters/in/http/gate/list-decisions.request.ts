// The query string of `GET /api/gate/decisions`.
import { z } from "zod";
import { ListDecisionsQuery } from "../../../../core/gate/queries/list-decisions/list-decisions.query.ts";
import { wrongShape } from "../error.mapper.ts";
import { isWholeNumber } from "./decision-id.request.ts";

const DEFAULT_PAGE = 50;
const MAX_PAGE = 200;

const DECISIONS = ["allow", "ask", "deny"] as const;
const LAYERS = [
  "decide_rule",
  "team",
  "agent",
  "taint",
  "grant",
  "error",
] as const;

const decisionText = `decision must be a comma list of ${DECISIONS.join(", ")}`;
const layerText = `layer must be one of ${LAYERS.join(", ")}`;
const beforeText = "before must be a decision id";
const limitText = `limit must be a whole number from 1 to ${MAX_PAGE}`;

// The order of the keys is the order in which they are refused.
const schema = z.object({
  agent: z.string().optional(),
  thread: z.string().optional(),
  rule: z.string().optional(),
  decision: z
    .string()
    .transform((s) => s.split(","))
    .pipe(z.array(z.enum(DECISIONS, { error: decisionText })))
    .optional(),
  layer: z.enum(LAYERS, { error: layerText }).optional(),
  before: z
    .string()
    .refine(isWholeNumber, { error: beforeText })
    .transform(Number)
    .optional(),
  limit: z
    .string()
    .refine((s) => isWholeNumber(s) && Number(s) <= MAX_PAGE, {
      error: limitText,
    })
    .transform(Number)
    .optional(),
});

export class ListDecisionsRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(
    query: (name: string) => string | undefined,
  ): ListDecisionsRequest {
    // An empty filter is no filter; an empty `before` or `limit` is wrong.
    const parsed = schema.safeParse({
      agent: query("agent") || undefined,
      thread: query("thread") || undefined,
      rule: query("rule") || undefined,
      decision: query("decision") || undefined,
      layer: query("layer") || undefined,
      before: query("before"),
      limit: query("limit"),
    });
    if (!parsed.success) {
      throw wrongShape(parsed.error.issues.map((i) => i.message)[0] ?? "");
    }
    return new ListDecisionsRequest(parsed.data);
  }

  toQuery(): ListDecisionsQuery {
    const { agent, thread, rule, decision, layer, before, limit } = this.data;
    return new ListDecisionsQuery({
      limit: limit ?? DEFAULT_PAGE,
      ...(agent !== undefined && { agent }),
      ...(thread !== undefined && { thread }),
      ...(rule !== undefined && { rule }),
      ...(decision !== undefined && { decisions: decision }),
      ...(layer !== undefined && { layer }),
      ...(before !== undefined && { before }),
    });
  }
}
