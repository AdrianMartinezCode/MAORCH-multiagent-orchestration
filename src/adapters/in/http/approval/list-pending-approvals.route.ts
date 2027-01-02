import type { Hono } from "hono";
import type { ListPendingApprovalsPort } from "../../../../core/approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";

export function listPendingApprovalsRoute(
  app: Hono,
  listPending: ListPendingApprovalsPort,
): void {
  app.get("/api/approvals", (c) =>
    c.json(listPending.execute(new ListPendingApprovalsQuery())),
  );
}
