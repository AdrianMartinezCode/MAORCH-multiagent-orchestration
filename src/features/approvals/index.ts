// Approvals in the feature registry (ADR 0093, 0134): list_approvals and
// decide_approval, /api/approvals and pnpm cli approvals, approve and reject.
// The code is in the core and the adapters (ADR 0206); this entry goes when the
// registry's static list does.
import { APPROVALS_CLI } from "../../adapters/in/cli/approval/approval.commands.ts";
import { approvalRoutes } from "../../adapters/in/http/approval/approval.routes.ts";
import { APPROVALS_EXTERNAL } from "../../adapters/in/mcp/approval/approval.tools.ts";
import { defineFeature } from "../adapter-types.ts";

export const approvals = defineFeature({
  id: "approvals",
  routes: approvalRoutes,
  cli: APPROVALS_CLI,
  external: APPROVALS_EXTERNAL,
});
