// The two tools a granted outside session decides approvals with (ADR 0093).
// Only `/mcp/external` and its stdio bridge serve them: agents never get them.
import type { ExternalPart } from "../../../../features/types.ts";
import { decideApprovalTool } from "./decide-approval.tool.ts";
import { listApprovalsTool } from "./list-approvals.tool.ts";

/** In the order `tools/list` shows them. */
export const APPROVALS_EXTERNAL: ExternalPart = {
  tools: [listApprovalsTool, decideApprovalTool],
};
