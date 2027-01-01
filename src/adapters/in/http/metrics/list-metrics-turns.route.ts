import type { Hono } from "hono";
import type { ListMetricsTurnsPort } from "../../../../core/metrics/ports/in/list-metrics-turns.port.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import { ListMetricsTurnsRequest } from "./list-metrics-turns.request.ts";

export function listMetricsTurnsRoute(
  app: Hono,
  listMetricsTurns: ListMetricsTurnsPort,
  clock: Pick<Clock, "now">,
): void {
  app.get("/api/metrics/turns", (c) => {
    const request = ListMetricsTurnsRequest.parse(
      (k) => c.req.query(k),
      clock.now(),
    );
    return c.json(listMetricsTurns.execute(request.toQuery()));
  });
}
