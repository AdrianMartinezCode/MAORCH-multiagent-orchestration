// The query string of `GET /api/metrics`.
import { z } from "zod";
import { METRICS_BY } from "../../../../core/metrics/domain/model/metrics-rollup.ts";
import { parseScope } from "../../../../core/metrics/domain/model/metrics-scope.ts";
import { METRICS_BUCKETS } from "../../../../core/metrics/domain/model/metrics-series.ts";
import { GetMetricsQuery } from "../../../../core/metrics/queries/get-metrics/get-metrics.query.ts";
import { wrongShape } from "../error.mapper.ts";
import { resolveSince, SINCE_TEXT } from "./resolve-since.ts";

const byText = `by must be one of ${METRICS_BY.join(", ")}`;
const scopeText = "scope must be all, thread:<id>, agent:<id> or task:<id>";
const bucketText = `bucket must be one of ${METRICS_BUCKETS.join(", ")}`;

// The order of the keys is the order in which they are refused.
const schema = (now: number) =>
  z.object({
    by: z.enum(METRICS_BY, { error: byText }),
    scope: z
      .string()
      .optional()
      .transform((raw, ctx) => {
        const scope = parseScope(raw);
        if (scope) return scope;
        ctx.addIssue({ code: "custom", message: scopeText });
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
    bucket: z.enum(METRICS_BUCKETS, { error: bucketText }).optional(),
  });

export class GetMetricsRequest {
  private constructor(
    private readonly data: z.infer<ReturnType<typeof schema>>,
  ) {}

  static parse(
    query: (name: string) => string | undefined,
    now: number,
  ): GetMetricsRequest {
    const parsed = schema(now).safeParse({
      by: query("by") ?? "agent",
      scope: query("scope"),
      since: query("since"),
      bucket: query("bucket"),
    });
    if (!parsed.success) {
      throw wrongShape(parsed.error.issues.map((i) => i.message)[0] ?? "");
    }
    return new GetMetricsRequest(parsed.data);
  }

  toQuery(): GetMetricsQuery {
    const { by, scope, since, bucket } = this.data;
    return new GetMetricsQuery({
      by,
      scope,
      ...(since !== undefined && { since }),
      ...(bucket !== undefined && { bucket }),
    });
  }
}
