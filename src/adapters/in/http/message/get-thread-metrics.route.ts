// What each agent instance in the thread used over its turns (ADR 0057).
import type { Hono } from "hono";
import type { GetThreadMetricsPort } from "../../../../core/message/ports/in/get-thread-metrics.port.ts";
import { GetThreadMetricsQuery } from "../../../../core/message/queries/get-thread-metrics/get-thread-metrics.query.ts";

export function getThreadMetricsRoute(
  app: Hono,
  getThreadMetrics: GetThreadMetricsPort,
): void {
  app.get("/api/threads/:id/metrics", (c) =>
    c.json(
      getThreadMetrics.execute(new GetThreadMetricsQuery(c.req.param("id"))),
    ),
  );
}
