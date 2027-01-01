// `pnpm cli external <action>`: manages outside callers `external:<name>`
// (ADR 0066).
import type { AddExternalCallerPort } from "../../../../core/external-caller/ports/in/add-external-caller.port.ts";
import type { GrantApprovalsPort } from "../../../../core/external-caller/ports/in/grant-approvals.port.ts";
import type { ListExternalCallersPort } from "../../../../core/external-caller/ports/in/list-external-callers.port.ts";
import type { RemoveExternalCallerPort } from "../../../../core/external-caller/ports/in/remove-external-caller.port.ts";
import type { TrustAnswersPort } from "../../../../core/external-caller/ports/in/trust-answers.port.ts";
import { hookEntry } from "../subscription/notices-hook.ts";
import { UsageError } from "../usage-error.ts";
import { addExternalCallerCli } from "./add-external-caller.cli.ts";
import { setGrant } from "./grant-approvals.cli.ts";
import { listExternalCallersCli } from "./list-external-callers.cli.ts";
import { removeExternalCallerCli } from "./remove-external-caller.cli.ts";
import { revokeExternalCallerGrantCli } from "./revoke-external-caller-grant.cli.ts";
import { trustAnswersCli } from "./trust-answers.cli.ts";

export function external(
  {
    externalCallers,
    out,
  }: {
    externalCallers: {
      add: AddExternalCallerPort;
      list: ListExternalCallersPort;
      grantApprovals: GrantApprovalsPort;
      trustAnswers: TrustAnswersPort;
      remove: RemoveExternalCallerPort;
    };
    out: (line: string) => void;
  },
  action: string,
  name: string | undefined,
  port: number,
  save = false,
  canApprove = false,
): void {
  if (action === "list") {
    listExternalCallersCli(externalCallers.list, out);
    return;
  }
  if (!name) throw new UsageError(`external ${action} needs <name>`);
  switch (action) {
    case "hook":
      out(
        `Merge this into ~/.claude/settings.json. After each turn it waits for notices of what the session follows and wakes it (ADR 0118). It needs the token saved with external add ${name} --save:`,
      );
      out(JSON.stringify(hookEntry(name, port), null, 2));
      return;
    case "grant":
      setGrant(externalCallers.grantApprovals, name, true, out);
      return;
    case "revoke":
      revokeExternalCallerGrantCli(externalCallers.grantApprovals, name, out);
      return;
    case "trust-answers":
    case "untrust-answers":
      trustAnswersCli(
        externalCallers.trustAnswers,
        name,
        action === "trust-answers",
        out,
      );
      return;
    case "remove":
      removeExternalCallerCli(externalCallers.remove, name, out);
      return;
    case "add":
      addExternalCallerCli(
        externalCallers.add,
        { name, canApprove, save, port },
        out,
      );
      return;
    default:
      throw new UsageError(
        `unknown external action '${action}' (add, list, remove, grant, revoke, trust-answers, untrust-answers, hook)`,
      );
  }
}
