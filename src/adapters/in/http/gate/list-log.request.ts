// The query string of `GET /api/log`.
import { z } from "zod";
import { ListLogQuery } from "../../../../core/gate/queries/list-log/list-log.query.ts";
import { wrongShape } from "../error.mapper.ts";

const limitText = "limit must be a positive integer";

const schema = z.object({
  thread: z.string().optional(),
  limit: z
    .string()
    .optional()
    .transform((raw, ctx) => {
      if (raw === undefined) return undefined;
      const limit = Number(raw);
      if (Number.isInteger(limit) && limit > 0) return limit;
      ctx.addIssue({ code: "custom", message: limitText });
      return z.NEVER;
    }),
});

export class ListLogRequest {
  private constructor(private readonly data: z.infer<typeof schema>) {}

  static parse(query: (name: string) => string | undefined): ListLogRequest {
    const parsed = schema.safeParse({
      thread: query("thread"),
      limit: query("limit"),
    });
    if (!parsed.success) {
      throw wrongShape(parsed.error.issues.map((i) => i.message)[0] ?? "");
    }
    return new ListLogRequest(parsed.data);
  }

  toQuery(): ListLogQuery {
    const { thread, limit } = this.data;
    return new ListLogQuery({
      ...(thread !== undefined && { thread }),
      ...(limit !== undefined && { limit }),
    });
  }
}
