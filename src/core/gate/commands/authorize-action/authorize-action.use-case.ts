import { ActionDeniedError } from "../../domain/errors/action-denied.error.ts";
import { actionLabel, auditEntry } from "../../domain/model/audit-entry.ts";
import { describeDecision } from "../../domain/model/gate-result.ts";
import type { AuthorizeActionPort } from "../../ports/in/authorize-action.port.ts";
import type { ActionPolicy } from "../../ports/out/action.policy.ts";
import type { AuditLog } from "../../ports/out/audit.log.ts";
import type { AuthorizeActionCommand } from "./authorize-action.command.ts";

/**
 * Asks the policy whether `caller` may do the action and audits the answer. A
 * caller outside a turn has no tool-call chain and no approvals: the answer is
 * the decision, and the caller applies the action once this resolves.
 */
export class AuthorizeActionUseCase implements AuthorizeActionPort {
  constructor(
    private readonly policy: ActionPolicy,
    private readonly auditLog: Pick<AuditLog, "audit">,
  ) {}

  async execute({
    caller,
    action,
    facts,
    team,
  }: AuthorizeActionCommand): Promise<void> {
    const result = await this.policy.decide({
      agent: caller,
      action,
      ...(facts && { task: facts }),
      ...(team && { team }),
    });
    this.auditLog.audit(auditEntry(caller, actionLabel(action), result));
    if (result.decision !== "allow") {
      throw new ActionDeniedError(describeDecision(result));
    }
  }
}
