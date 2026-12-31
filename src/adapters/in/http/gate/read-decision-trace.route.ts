import type { Hono } from "hono";
import type { ReadDecisionTracePort } from "../../../../core/gate/ports/in/read-decision-trace.port.ts";
import { DecisionIdRequest } from "./decision-id.request.ts";

export function readDecisionTraceRoute(
  app: Hono,
  readDecisionTrace: ReadDecisionTracePort,
): void {
  app.get("/api/gate/decisions/:id/trace", (c) => {
    const query = DecisionIdRequest.parse(c.req.param("id")).toTraceQuery();
    const found = readDecisionTrace.execute(query);
    if (found.kind === "not_recorded") {
      return c.json({ error: "not_recorded", recordingMode: found.mode }, 404);
    }
    return c.json(found.trace);
  });
}
