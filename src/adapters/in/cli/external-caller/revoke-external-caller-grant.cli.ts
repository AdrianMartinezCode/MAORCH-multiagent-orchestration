// `pnpm cli external revoke <name>` (ADR 0093).
import type { GrantApprovalsPort } from "../../../../core/external-caller/ports/in/grant-approvals.port.ts";
import { setGrant } from "./grant-approvals.cli.ts";

export function revokeExternalCallerGrantCli(
  grantApprovals: GrantApprovalsPort,
  name: string,
  out: (line: string) => void,
): void {
  setGrant(grantApprovals, name, false, out);
}
