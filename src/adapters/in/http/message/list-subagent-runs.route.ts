// The runs of one subagent node in the tree (ADR 0052).
import type { Hono } from "hono";
import type { ListSubagentRunsPort } from "../../../../core/message/ports/in/list-subagent-runs.port.ts";
import { ListSubagentRunsQuery } from "../../../../core/message/queries/list-subagent-runs/list-subagent-runs.query.ts";

export function listSubagentRunsRoute(
  app: Hono,
  listSubagentRuns: ListSubagentRunsPort,
): void {
  app.get("/api/threads/:id/subagents", (c) => {
    const agent = c.req.query("agent");
    const type = c.req.query("type");
    if (!agent || !type) return c.json({ error: "give agent and type" }, 400);
    return c.json(
      listSubagentRuns.execute(
        new ListSubagentRunsQuery(c.req.param("id"), agent, type),
      ),
    );
  });
}
