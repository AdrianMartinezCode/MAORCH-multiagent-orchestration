// `GET /api/threads/:id/graph` (ADR 0043).
import type { Hono } from "hono";
import type { GetThreadGraphPort } from "../../../../core/message/ports/in/get-thread-graph.port.ts";
import { GetThreadGraphQuery } from "../../../../core/message/queries/get-thread-graph/get-thread-graph.query.ts";

export function getThreadGraphRoute(
  app: Hono,
  getThreadGraph: GetThreadGraphPort,
): void {
  app.get("/api/threads/:id/graph", (c) =>
    c.json(getThreadGraph.execute(new GetThreadGraphQuery(c.req.param("id")))),
  );
}
