import { auditDetail } from "../../gate/domain/model/gate-result.ts";
import type { AuditLog } from "../../gate/ports/out/audit.log.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import type { DenyTurnCommand } from "./deny-turn.command.ts";
import type { DenyTurnPort } from "./deny-turn.port.ts";

/** The audit row of a refused turn and the failure of its message, together. */
export class DenyTurnUseCase implements DenyTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly auditLog: Pick<AuditLog, "audit">,
    private readonly queue: Pick<MessageQueue, "fail">,
  ) {}

  execute({ messageId, agent, check, error }: DenyTurnCommand): void {
    this.unitOfWork.run(() => {
      this.auditLog.audit({
        agent,
        action: "turn",
        args: {},
        decision: check.decision,
        rule: check.rule,
        messageId,
        ...auditDetail(check),
      });
      this.queue.fail(messageId, error);
    });
  }
}
