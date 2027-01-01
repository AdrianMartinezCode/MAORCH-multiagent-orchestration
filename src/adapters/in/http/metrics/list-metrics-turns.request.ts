// The query string of `GET /api/metrics/turns`.
import { z } from "zod";
import { ListMetricsTurnsQuery } from "../../../../core/metrics/queries/list-metrics-turns/list-metrics-turns.query.ts";
import { wrongShape } from "../error.mapper.ts";
import { resolveSince, SINCE_TEXT } from "./resolve-since.ts";

const DEFAULT_TURNS = 50;
const MAX_TURNS = 500;

const limitText = `limit must be a whole number from 1 to ${MAX_TURNS}`;

// The order of the keys is the order in which they are refused.
const schema = (now: number) =>
  z.object({
    limit: z
      .string()
      .optional()
      .transform((raw, ctx) => {
        const limit = raw === undefined ? DEFAULT_TURNS : Number(raw);
        if (Number.isInteger(limit) && limit >= 1 && limit <= MAX_TURNS) {
          return limit;
        }
        ctx.addIssue({ code: "custom", message: limitText });
        return z.NEVER;
      }),
    since: z
      .string()
      .optional()
      .transform((raw, ctx) => {
        const since = resolveSince(raw, now);
        if (since !== null) return since;
        ctx.addIssue({ code: "custom", message: SINCE_TEXT });
        return z.NEVER;
      }),
    agent: z.string().optional(),
    thread: z.string().optional(),
  });

export class ListMetricsTurnsRequest {
  private constructor(
    private readonly data: z.infer<ReturnType<typeof schema>>,
  ) {}

  static parse(
    query: (name: string) => string | undefined,
    now: number,
  ): ListMetricsTurnsRequest {
    const parsed = schema(now).safeParse({
      limit: query("limit"),
      since: query("since"),
      agent: query("agent"),
      thread: query("thread"),
    });
    if (!parsed.success) {
      throw wrongShape(parsed.error.issues.map((i) => i.message)[0] ?? "");
    }
    return new ListMetricsTurnsRequest(parsed.data);
  }

  toQuery(): ListMetricsTurnsQuery {
    const { limit, since, agent, thread } = this.data;
    return new ListMetricsTurnsQuery({
      limit,
      ...(agent && { agent }),
      ...(thread && { thread }),
      ...(since !== undefined && { since }),
    });
  }
}
