import type { Hono } from "hono";
import { ApprovalNotPendingError } from "../../../../core/approval/domain/errors/approval-not-pending.error.ts";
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
    try {
      return c.json(decideApproval.execute(command).approval);
    } catch (e) {
      // This route words it shorter than the use case does.
      if (e instanceof ApprovalNotPendingError) {
        return c.json({ error: `approval ${id} is ${e.status}` }, 409);
      }
      throw e;
    }
  });
}
