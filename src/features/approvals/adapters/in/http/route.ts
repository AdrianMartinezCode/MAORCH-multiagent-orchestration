import type { Hono } from "hono";
import { DecideApprovalCommand } from "../../../../../core/approval/commands/decide-approval/decide-approval.command.ts";
import { ApprovalNotFoundError } from "../../../../../core/approval/domain/errors/approval-not-found.error.ts";
import { ApprovalNotPendingError } from "../../../../../core/approval/domain/errors/approval-not-pending.error.ts";
import { ApprovalStaleError } from "../../../../../core/approval/domain/errors/approval-stale.error.ts";
import { ListPendingApprovalsQuery } from "../../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";

/**
 * `GET /api/approvals` lists pending requests; `POST /api/approvals/:id`
 * with `{ approve, reason? }` decides one (ADR 0037).
 */
export function approvalRoutes(app: Hono, deps: FeatureDeps): void {
  app.get("/api/approvals", (c) =>
    c.json(deps.approvals.listPending.execute(new ListPendingApprovalsQuery())),
  );

  app.post("/api/approvals/:id", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const approve = body?.approve;
    const reason = body?.reason;
    if (
      typeof approve !== "boolean" ||
      (reason !== undefined && typeof reason !== "string")
    ) {
      return c.json(
        { error: 'expected JSON { "approve": boolean, "reason"?: string }' },
        400,
      );
    }
    try {
      const { approval } = deps.approvals.decide.execute(
        new DecideApprovalCommand("human", id, approve, reason),
      );
      return c.json(approval);
    } catch (e) {
      if (e instanceof ApprovalNotFoundError) {
        return c.json({ error: e.message }, 404);
      }
      // This route words it shorter than the use case does.
      if (e instanceof ApprovalNotPendingError) {
        return c.json({ error: `approval ${id} is ${e.status}` }, 409);
      }
      if (e instanceof ApprovalStaleError) {
        return c.json({ error: e.message }, 409);
      }
      throw e;
    }
  });
}
