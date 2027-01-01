// The runs of one subagent node in the tree (ADR 0052).
import type { Hono } from "hono";
import type { ListSubagentRunsPort } from "../../../../core/message/ports/in/list-subagent-runs.port.ts";
import { ListSubagentRunsRequest } from "./list-subagent-runs.request.ts";

export function listSubagentRunsRoute(
  app: Hono,
  listSubagentRuns: ListSubagentRunsPort,
): void {
  app.get("/api/threads/:id/subagents", (c) => {
    const request = ListSubagentRunsRequest.parse(
      c.req.query("agent"),
      c.req.query("type"),
    );
    return c.json(listSubagentRuns.execute(request.toQuery(c.req.param("id"))));
  });
}
