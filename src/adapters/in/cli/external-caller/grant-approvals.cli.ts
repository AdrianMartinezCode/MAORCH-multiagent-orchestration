// `pnpm cli external grant <name>`: the only way to set the grant (ADR 0093),
// no route or tool does.
import { GrantApprovalsCommand } from "../../../../core/external-caller/commands/grant-approvals/grant-approvals.command.ts";
import type { GrantApprovalsPort } from "../../../../core/external-caller/ports/in/grant-approvals.port.ts";

/** Gives or takes the grant and says which; `revoke` shares it. */
export function setGrant(
  grantApprovals: GrantApprovalsPort,
  name: string,
  on: boolean,
  out: (line: string) => void,
): void {
  if (!grantApprovals.execute(new GrantApprovalsCommand(name, on))) {
    throw new Error(`no external:${name}`);
  }
  out(
    on
      ? `external:${name} can now approve and reject actions in its own tasks`
      : `external:${name} can no longer decide approvals`,
  );
}
