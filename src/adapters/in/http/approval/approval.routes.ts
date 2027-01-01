// Approvals over HTTP (ADR 0037): the page lists and decides them as the human.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../features/feature-deps.ts";
import { decideApprovalRoute } from "./decide-approval.route.ts";
import { listPendingApprovalsRoute } from "./list-pending-approvals.route.ts";

export function approvalRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "approvals">,
): void {
  listPendingApprovalsRoute(app, deps.approvals.listPending);
  decideApprovalRoute(app, deps.approvals.decide);
}
