import type { Hono } from "hono";
import type { GetMetricsPort } from "../../../../core/metrics/ports/in/get-metrics.port.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import { GetMetricsRequest } from "./get-metrics.request.ts";

/**
 * `GET /api/metrics?by=agent|thread|task|model&scope=&since=` answers
 * `{ summary, rows }` (redesign step 11, ADR 0115 addendum). By agent, each
 * row also names the agent's own `model:` as written (a chain stays a chain).
 */
export function getMetricsRoute(
  app: Hono,
  getMetrics: GetMetricsPort,
  clock: Pick<Clock, "now">,
): void {
  app.get("/api/metrics", (c) => {
    const request = GetMetricsRequest.parse((k) => c.req.query(k), clock.now());
    return c.json(getMetrics.execute(request.toQuery()));
  });
}
