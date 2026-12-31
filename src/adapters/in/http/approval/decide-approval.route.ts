import type { Hono } from "hono";
import type { DecideApprovalPort } from "../../../../core/approval/ports/in/decide-approval.port.ts";
import { DecideApprovalRequest } from "./decide-approval.request.ts";

export function decideApprovalRoute(
  app: Hono,
  decideApproval: DecideApprovalPort,
): void {
  app.post("/api/approvals/:id", async (c) => {
    const id = c.req.param("id");
    const body: unknown = await c.req.json().catch(() => null);
    const command = DecideApprovalRequest.parse(body).toCommand("human", id);
    return c.json(decideApproval.execute(command).approval);
  });
}
